import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CoordinatorSocketError } from '@stream-io/ws/coordinator';
import { StreamChat } from '../../src';
import { isWSFailure } from '../../src/errors';
import { FakeWebSocket, tokenFor } from './test-utils/FakeWebSocket';
import type { APIError } from '../../src/errors';
import type { Event } from '../../src';

/**
 * The client's WebSocket, through `connectUser` and a fake `WebSocket`: what goes on the wire, and
 * what the client is told of the connection. Dialling, the handshake, the health check and the
 * backoff themselves belong to `@stream-io/ws` and are tested there.
 */

const USER = { id: 'amin', name: 'Amin' };

const newClient = () =>
  new StreamChat('api-key', { client: { allowServerSideConnect: true } });

const connected = async (
  tokenOrProvider: Parameters<StreamChat['connectUser']>[1] = tokenFor('amin'),
) => {
  const client = newClient();
  await client.connectUser(USER, tokenOrProvider);
  return { client, socket: FakeWebSocket.last };
};

const settled = (promise: Promise<unknown>) =>
  Promise.race([
    promise.then(
      () => 'resolved',
      (error: Error) => `rejected: ${error.message}`,
    ),
    new Promise((resolve) => setTimeout(() => resolve('pending'), 0)),
  ]);

describe('connection', () => {
  beforeEach(() => {
    FakeWebSocket.install();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('the URL', () => {
    it('names the endpoint, the API key, the auth type and the client', async () => {
      const { client, socket } = await connected();
      const url = new URL(socket.url);

      expect(`${url.protocol}//${url.host}${url.pathname}`).toBe(
        'wss://chat.stream-io-api.com/api/v2/connect',
      );
      expect(url.searchParams.get('api_key')).toBe('api-key');
      expect(url.searchParams.get('stream-auth-type')).toBe('jwt');
      expect(url.searchParams.get('X-Stream-Client')).toBe(client.getUserAgent());
    });

    it('does not carry the auth payload', async () => {
      const { socket } = await connected();
      const url = new URL(socket.url);

      expect(url.searchParams.get('json')).toBeNull();
      expect(url.searchParams.get('authorization')).toBeNull();
      expect(socket.url).not.toContain(tokenFor('amin'));
    });

    it('uses stream-auth-type=anonymous for anonymous users', async () => {
      const client = newClient();
      await client.connectAnonymousUser();

      expect(new URL(FakeWebSocket.last.url).searchParams.get('stream-auth-type')).toBe(
        'anonymous',
      );
    });

    it('includes the configured extra params', async () => {
      const client = newClient();
      client.wsConnection.updateConfig({
        urlParams: new URLSearchParams({ device: 'ios' }),
      });
      await client.connectUser(USER, tokenFor('amin'));

      expect(new URL(FakeWebSocket.last.url).searchParams.get('device')).toBe('ios');
    });

    it('follows the client base URL', async () => {
      const client = newClient();
      client.setBaseURL('http://localhost:3030');
      await client.connectUser(USER, tokenFor('amin'));

      expect(
        FakeWebSocket.last.url.startsWith('ws://localhost:8800/api/v2/connect?'),
      ).toBe(true);
    });
  });

  describe('the auth frame', () => {
    it('is the first frame, with the token, the user and the products', async () => {
      const { socket } = await connected();

      expect(socket.frames).toHaveLength(1);
      expect(socket.authFrame).toEqual({
        products: ['chat'],
        token: tokenFor('amin'),
        user_details: USER,
      });
    });

    it('carries a non-empty placeholder token for anonymous users', async () => {
      const client = newClient();
      await client.connectAnonymousUser();

      expect(FakeWebSocket.last.authFrame.token).toBe('anonymous');
      expect(FakeWebSocket.last.authFrame.products).toEqual(['chat']);
    });

    it('carries the token a provider returned', async () => {
      const { socket } = await connected(() => Promise.resolve(tokenFor('amin')));

      expect(socket.authFrame.token).toBe(tokenFor('amin'));
    });

    it('asks the provider once for the first connection', async () => {
      const provider = vi.fn().mockResolvedValue(tokenFor('amin'));
      await connected(provider);

      expect(provider).toHaveBeenCalledTimes(1);
    });
  });

  describe('an auth frame that cannot be sent', () => {
    it('dials again', async () => {
      vi.useFakeTimers();
      FakeWebSocket.sendThrows = true;
      const client = newClient();
      const connecting = client.connectUser(USER, tokenFor('amin'));
      await vi.advanceTimersByTimeAsync(100);
      expect(client.wsConnection.isHealthy).toBe(false);

      FakeWebSocket.sendThrows = false;
      await vi.advanceTimersByTimeAsync(10_000);

      await expect(connecting).resolves.toMatchObject({ type: 'connection.ok' });
      expect(FakeWebSocket.instances.length).toBeGreaterThan(1);
    });
  });

  describe('connection.ok', () => {
    it('resolves connectUser with the event and publishes the connection id', async () => {
      const client = newClient();
      const hello = await client.connectUser(USER, tokenFor('amin'));

      expect(hello).toMatchObject({ connection_id: 'conn-1', type: 'connection.ok' });
      expect(client.connectionIdManager.connectionId).toBe('conn-1');
      expect(client.wsConnection.isHealthy).toBe(true);
      expect(client.wsConnection.state.getLatestValue().lastHealthyAt).toBeInstanceOf(
        Date,
      );
    });

    it('has a connection id by the time it reports healthy and by the time the event is heard', async () => {
      const client = newClient();
      const seen: (string | undefined)[] = [];
      client.wsConnection.state.subscribeWithSelector(
        ({ isHealthy }) => ({ isHealthy }),
        ({ isHealthy }) => {
          if (isHealthy) seen.push(client.connectionIdManager.connectionId);
        },
      );
      client.on('connection.ok', () => {
        seen.push(client.connectionIdManager.connectionId);
        seen.push(String(client.wsConnection.isHealthy));
      });

      await client.connectUser(USER, tokenFor('amin'));

      expect(seen).toEqual(['conn-1', 'conn-1', 'true']);
    });

    it('passes wire timestamps through untouched', async () => {
      const client = newClient();
      const hello = (await client.connectUser(USER, tokenFor('amin'))) as {
        created_at: number;
        me: { created_at: number };
      };

      expect(hello.created_at).toBe(1628678564222203145);
      expect(hello.me.created_at).toBe(1627391903293696000);
    });

    it('does not take another first frame for a connection', async () => {
      FakeWebSocket.install('open');
      const client = newClient();
      const connecting = client.connectUser(USER, tokenFor('amin'));
      await new Promise((resolve) => setTimeout(resolve, 0));

      FakeWebSocket.last.receive({ connection_id: 'x', type: 'health.check' });

      expect(await settled(connecting)).toBe('pending');
      expect(client.wsConnection.isHealthy).toBe(false);

      FakeWebSocket.last.hello('conn-ok');
      await connecting;
      expect(client.connectionIdManager.connectionId).toBe('conn-ok');
      await client.disconnectUser();
    });
  });

  describe('events', () => {
    it('dispatches every frame to the client, the health check included', async () => {
      const { client, socket } = await connected();
      const types: string[] = [];
      client.on((event: Event) => types.push(event.type));

      socket.receive({ type: 'health.check', connection_id: 'conn-1' });
      socket.receive({ type: 'notification.mark_read', total_unread_count: 3 });

      expect(types).toEqual(['health.check', 'notification.mark_read']);
    });

    it('stamps received_at on the events it dispatches', async () => {
      const { client, socket } = await connected();
      const events: Event[] = [];
      client.on('typing.start', (event) => events.push(event));

      socket.receive({ type: 'typing.start', cid: 'messaging:x' });

      expect(typeof events[0].received_at).toBe('number');
    });

    it('skips a frame that is not JSON instead of throwing', async () => {
      const { client, socket } = await connected();
      const onEvent = vi.fn();
      client.on(onEvent);

      expect(() => socket.receive('not json')).not.toThrow();
      expect(onEvent).not.toHaveBeenCalled();
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('hears nothing from a socket that was replaced', async () => {
      const { client, socket } = await connected();
      await client.closeConnection();
      await client.openConnection();
      const onEvent = vi.fn();
      client.on('typing.start', onEvent);

      socket.receive({ type: 'typing.start', cid: 'messaging:x' });

      expect(onEvent).not.toHaveBeenCalled();
    });
  });

  describe('the user details', () => {
    it('are the current ones on a redial, not those of the first connect', async () => {
      vi.useFakeTimers();
      const { client, socket } = await connected();
      client.dispatchEvent({
        type: 'user.updated',
        user: { id: 'amin', name: 'Bea' },
      } as unknown as Event);

      socket.drop();
      await vi.advanceTimersByTimeAsync(1000);

      expect(FakeWebSocket.last).not.toBe(socket);
      expect(FakeWebSocket.last.authFrame.user_details).toMatchObject({
        id: 'amin',
        name: 'Bea',
      });
    });
  });

  describe('a refused client', () => {
    // The API answers some handshake refusals (an invalid API key, for one) with a frame that has an
    // `error` and no `type`.
    it('stops at a refusal frame that carries no type', async () => {
      vi.useFakeTimers();
      FakeWebSocket.install('open');
      const client = newClient();
      const outcome = client
        .connectUser(USER, tokenFor('amin'))
        .catch((error: APIError) => error);
      await vi.advanceTimersByTimeAsync(0);

      FakeWebSocket.last.receive({
        error: { code: 2, message: 'api_key not valid', StatusCode: 401 },
      });
      FakeWebSocket.last.drop();
      await vi.advanceTimersByTimeAsync(20_000);

      expect(FakeWebSocket.instances).toHaveLength(1);
      expect(JSON.parse(((await outcome) as APIError).message)).toMatchObject({
        code: 2,
        isWSFailure: false,
      });
    });

    it('rejects connectUser with the error of the frame and does not dial again', async () => {
      vi.useFakeTimers();
      FakeWebSocket.install('open');
      const client = newClient();
      const connecting = client.connectUser(USER, tokenFor('amin'));
      const outcome = connecting.catch((error: APIError) => error);
      await vi.advanceTimersByTimeAsync(0);

      FakeWebSocket.last.refuse(2, 401, 'api_key not valid');
      const error = (await outcome) as APIError;

      expect(JSON.parse(error.message)).toMatchObject({
        code: 2,
        isWSFailure: false,
        StatusCode: 401,
      });
      expect(isWSFailure(error)).toBe(false);
      expect(error.cause).toBeInstanceOf(CoordinatorSocketError);

      await vi.advanceTimersByTimeAsync(60_000);
      expect(FakeWebSocket.instances).toHaveLength(1);
    });

    it('fails a request that was waiting for the connection id', async () => {
      FakeWebSocket.install('open');
      const client = newClient();
      client.wsConnection.updateConfig({ connectTimeoutMs: 1000 });
      client.connectUser(USER, tokenFor('amin')).catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 0));
      const waiting = Promise.resolve(client.connectionIdManager.getConnectionId());

      FakeWebSocket.last.refuse(2, 401, 'api_key not valid');

      await expect(waiting).rejects.toThrow();
    });

    it('dispatches the connection.error frame', async () => {
      FakeWebSocket.install('open');
      const client = newClient();
      const onError = vi.fn();
      client.on('connection.error', onError);
      const connecting = client
        .connectUser(USER, tokenFor('amin'))
        .catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 0));

      FakeWebSocket.last.refuse(2, 401);
      await connecting;

      expect(onError).toHaveBeenCalledTimes(1);
    });
  });

  describe('tokens', () => {
    it('rejects connectUser when the token provider fails', async () => {
      const client = newClient();

      await expect(
        client.connectUser(USER, () => Promise.reject(new Error('no token today'))),
      ).rejects.toThrow(
        /Call to tokenProvider failed with message: Error: no token today/,
      );
      expect(FakeWebSocket.instances).toHaveLength(0);
    });

    it('rejects, without opening a socket, when the provider returns a token for another user', async () => {
      const client = newClient();

      await expect(
        client.connectUser(USER, () => Promise.resolve(tokenFor('somebody-else'))),
      ).rejects.toThrow(
        'userToken does not have a user_id or is not matching with user.id',
      );
      expect(FakeWebSocket.instances).toHaveLength(0);
      expect(client.wsConnection.isHealthy).toBe(false);
    });

    it('still rejects a static token for another user before connecting', async () => {
      const client = newClient();

      await expect(client.connectUser(USER, tokenFor('somebody-else'))).rejects.toThrow(
        'userToken does not have a user_id or is not matching with user.id',
      );
      expect(FakeWebSocket.instances).toHaveLength(0);
    });

    it('refreshes a token the server refused (code 40) and connects with the new one', async () => {
      vi.useFakeTimers();
      FakeWebSocket.install('open');
      const fresh = tokenFor('amin', { iat: 2 });
      const provider = vi
        .fn()
        .mockResolvedValueOnce(tokenFor('amin'))
        .mockResolvedValue(fresh);
      const client = newClient();
      const connecting = client.connectUser(USER, provider);
      await vi.advanceTimersByTimeAsync(0);

      FakeWebSocket.last.refuse(40, 401, 'token expired');
      await vi.advanceTimersByTimeAsync(1000);
      expect(FakeWebSocket.instances).toHaveLength(2);
      FakeWebSocket.last.hello();
      await connecting;

      expect(provider).toHaveBeenCalledTimes(2);
      expect(FakeWebSocket.last.authFrame.token).toBe(fresh);
      // One token for the socket and the requests alike.
      expect(client.tokenManager.getToken()).toBe(fresh);
    });

    it('refreshes the token when it expires on a live connection, then reconnects', async () => {
      vi.useFakeTimers();
      const fresh = tokenFor('amin', { iat: 2 });
      const provider = vi
        .fn()
        .mockResolvedValueOnce(tokenFor('amin'))
        .mockResolvedValue(fresh);
      const { client, socket } = await connected(provider);
      const settle = vi.spyOn(client, '_settleConnectPromises');

      socket.refuse(40, 401, 'token expired');
      expect(client.wsConnection.isHealthy).toBe(false);
      await vi.advanceTimersByTimeAsync(1000);

      expect(provider).toHaveBeenCalledTimes(2);
      expect(FakeWebSocket.last).not.toBe(socket);
      expect(FakeWebSocket.last.authFrame.token).toBe(fresh);
      expect(client.wsConnection.isHealthy).toBe(true);
      expect(settle).toHaveBeenCalled();
    });

    it('uses a token a request already refreshed instead of asking the provider again', async () => {
      vi.useFakeTimers();
      const fresh = tokenFor('amin', { iat: 2 });
      const provider = vi
        .fn()
        .mockResolvedValueOnce(tokenFor('amin'))
        .mockResolvedValue(fresh);
      const { client, socket } = await connected(provider);

      // What `ApiClient` does when a request is answered with code 40.
      await client.tokenManager.loadToken();
      socket.refuse(40, 401, 'token expired');
      await vi.advanceTimersByTimeAsync(1000);

      expect(provider).toHaveBeenCalledTimes(2);
      expect(FakeWebSocket.last.authFrame.token).toBe(fresh);
    });

    it('sends the token a request refreshed on an ordinary redial', async () => {
      vi.useFakeTimers();
      const fresh = tokenFor('amin', { iat: 2 });
      const provider = vi
        .fn()
        .mockResolvedValueOnce(tokenFor('amin'))
        .mockResolvedValue(fresh);
      const { client, socket } = await connected(provider);

      await client.tokenManager.loadToken();
      socket.drop();
      await vi.advanceTimersByTimeAsync(1000);

      expect(FakeWebSocket.last).not.toBe(socket);
      expect(FakeWebSocket.last.authFrame.token).toBe(fresh);
      expect(provider).toHaveBeenCalledTimes(2);
    });

    it('retries a refresh that fails once while the first connect is pending', async () => {
      vi.useFakeTimers();
      FakeWebSocket.install('open');
      const fresh = tokenFor('amin', { iat: 2 });
      const provider = vi
        .fn()
        .mockResolvedValueOnce(tokenFor('amin'))
        .mockRejectedValueOnce(new Error('backend hiccup'))
        .mockResolvedValue(fresh);
      const client = newClient();
      const connecting = client.connectUser(USER, provider);
      await vi.advanceTimersByTimeAsync(0);

      FakeWebSocket.behavior = 'accept';
      FakeWebSocket.last.refuse(40, 401, 'token expired');
      await vi.advanceTimersByTimeAsync(10_000);

      await expect(connecting).resolves.toMatchObject({ type: 'connection.ok' });
      expect(provider).toHaveBeenCalledTimes(3);
      expect(FakeWebSocket.last.authFrame.token).toBe(fresh);
    });

    it('asks the provider again after a refresh it never answered', async () => {
      vi.useFakeTimers();
      const fresh = tokenFor('amin', { iat: 2 });
      const provider = vi
        .fn()
        .mockResolvedValueOnce(tokenFor('amin'))
        .mockReturnValueOnce(new Promise(() => undefined))
        .mockResolvedValue(fresh);
      const { client, socket } = await connected(provider);

      socket.refuse(40, 401, 'token expired');
      await vi.advanceTimersByTimeAsync(30_000);

      expect(provider).toHaveBeenCalledTimes(3);
      expect(FakeWebSocket.last.authFrame.token).toBe(fresh);
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('does not let a token load that was overtaken put back its older token', async () => {
      let answerSlow: (token: string) => void = () => undefined;
      const fresh = tokenFor('amin', { iat: 2 });
      const provider = vi
        .fn()
        .mockResolvedValueOnce(tokenFor('amin'))
        .mockReturnValueOnce(new Promise<string>((resolve) => (answerSlow = resolve)))
        .mockResolvedValue(fresh);
      const { client } = await connected(provider);

      const slow = client.tokenManager.loadToken();
      await client.tokenManager.loadToken();
      answerSlow(tokenFor('amin', { iat: 1 }));
      await slow;

      expect(client.tokenManager.token).toBe(fresh);
    });

    it('gives up on an expired static token, which cannot be replaced', async () => {
      vi.useFakeTimers();
      const { client, socket } = await connected();
      socket.refuse(40, 401, 'token expired');
      await vi.advanceTimersByTimeAsync(60_000);

      expect(FakeWebSocket.instances).toHaveLength(1);
      expect(client.wsConnection.isHealthy).toBe(false);
      expect(() => client.connectionIdManager.getConnectionId()).toThrow(
        /No connection id is available/,
      );
    });

    it('opens a new connection when the app comes back after the socket gave up', async () => {
      vi.useFakeTimers();
      const { client, socket } = await connected();
      socket.refuse(40, 401, 'token expired');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(FakeWebSocket.instances).toHaveLength(1);

      client.wsConnection.networkMonitor.notifyForeground();
      await vi.advanceTimersByTimeAsync(0);

      expect(FakeWebSocket.instances).toHaveLength(2);
      expect(client.wsConnection.isHealthy).toBe(true);

      // The watch ended with the new connection.
      client.wsConnection.networkMonitor.notifyForeground();
      await vi.advanceTimersByTimeAsync(0);
      expect(FakeWebSocket.instances).toHaveLength(2);
    });

    it('opens a new connection when the network returns after the socket gave up', async () => {
      vi.useFakeTimers();
      const { client, socket } = await connected();
      socket.refuse(40, 401, 'token expired');
      await vi.advanceTimersByTimeAsync(1000);

      client.networkConnection.setStatus(false);
      client.networkConnection.setStatus(true);
      await vi.advanceTimersByTimeAsync(0);

      expect(FakeWebSocket.instances).toHaveLength(2);
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('does not reopen a connection the user closed', async () => {
      vi.useFakeTimers();
      const { client, socket } = await connected();
      socket.refuse(40, 401, 'token expired');
      await vi.advanceTimersByTimeAsync(1000);
      await client.closeConnection();

      client.wsConnection.networkMonitor.notifyForeground();
      await vi.advanceTimersByTimeAsync(1000);

      expect(FakeWebSocket.instances).toHaveLength(1);
    });

    it('keeps retrying while the provider fails on a reconnect, and stops at disconnect', async () => {
      vi.useFakeTimers();
      const provider = vi
        .fn()
        .mockResolvedValueOnce(tokenFor('amin'))
        .mockRejectedValue(new Error('backend down'));
      const { client, socket } = await connected(provider);

      socket.refuse(40, 401, 'token expired');
      await vi.advanceTimersByTimeAsync(20_000);
      const calls = provider.mock.calls.length;
      expect(calls).toBeGreaterThan(2);
      expect(FakeWebSocket.instances).toHaveLength(1);

      await client.disconnectUser();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(provider.mock.calls.length).toBe(calls);
    });
  });

  describe('the connection id', () => {
    it('is armed synchronously, so an un-awaited connectUser still gates requests', async () => {
      const client = newClient();
      const connecting = client.connectUser(USER, tokenFor('amin'));

      const id = client.connectionIdManager.getConnectionId();
      expect(id).toBeInstanceOf(Promise);
      expect(await id).toBe('conn-1');
      await connecting;
    });

    it('is dropped the moment the socket drops, with the next one awaited', async () => {
      vi.useFakeTimers();
      const { client, socket } = await connected();

      socket.drop();

      expect(client.connectionIdManager.connectionId).toBeUndefined();
      const next = client.connectionIdManager.getConnectionId();
      expect(next).toBeInstanceOf(Promise);

      await vi.advanceTimersByTimeAsync(1000);
      expect(await next).toBe('conn-2');
    });

    it('is dropped when the connection is closed', async () => {
      const { client } = await connected();

      await client.closeConnection();

      expect(client.connectionIdManager.connectionId).toBeUndefined();
      expect(client.wsConnection.isHealthy).toBe(false);
    });
  });

  describe('a dropped connection', () => {
    it('dials again, reports both edges and settles the connect promises', async () => {
      vi.useFakeTimers();
      const { client, socket } = await connected();
      const published: boolean[] = [];
      client.wsConnection.state.subscribeWithSelector(
        ({ isHealthy }) => ({ isHealthy }),
        ({ isHealthy }) => published.push(isHealthy),
      );
      published.length = 0;
      const interrupted = vi.spyOn(client.channelManager, 'markChannelsWatchInterrupted');
      const settle = vi.spyOn(client, '_settleConnectPromises');

      socket.drop();
      expect(published).toEqual([false]);
      expect(interrupted).toHaveBeenCalledTimes(1);
      expect(client.wsConnection.state.getLatestValue().lastUnhealthyAt).toBeInstanceOf(
        Date,
      );

      await vi.advanceTimersByTimeAsync(1000);

      expect(published).toEqual([false, true]);
      expect(FakeWebSocket.instances).toHaveLength(2);
      expect(client.connectionIdManager.connectionId).toBe('conn-2');
      expect(settle).toHaveBeenCalledTimes(1);
    });

    it('dials again after a close with code 1000 that carried no error frame', async () => {
      vi.useFakeTimers();
      const { client, socket } = await connected();

      socket.drop(1000);
      await vi.advanceTimersByTimeAsync(1000);

      expect(FakeWebSocket.instances).toHaveLength(2);
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('recovers the state once it is back', async () => {
      vi.useFakeTimers();
      const { client, socket } = await connected();
      const recovered = vi.fn();
      client.on('connection.recovered', recovered);

      socket.drop();
      await vi.advanceTimersByTimeAsync(1000);

      expect(recovered).toHaveBeenCalledTimes(1);
    });
  });

  describe('the health check', () => {
    it('pings every pingIntervalMs with the client id', async () => {
      vi.useFakeTimers();
      const { client, socket } = await connected();

      await vi.advanceTimersByTimeAsync(25_000);

      expect(socket.frames[1]).toEqual([
        { client_id: client.clientId, type: 'health.check' },
      ]);
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('dials again when nothing was heard for pingIntervalMs + healthCheckGracePeriodMs', async () => {
      vi.useFakeTimers();
      const { client, socket } = await connected();
      FakeWebSocket.answersPings = false;

      await vi.advanceTimersByTimeAsync(34_000);
      expect(client.wsConnection.isHealthy).toBe(true);

      await vi.advanceTimersByTimeAsync(4_000);
      expect(FakeWebSocket.last).not.toBe(socket);
      expect(client.wsConnection.state.getLatestValue().lastUnhealthyAt).toBeInstanceOf(
        Date,
      );
    });

    it('takes its timings from the configuration at connect', async () => {
      vi.useFakeTimers();
      const client = newClient();
      client.wsConnection.updateConfig({ pingIntervalMs: 5_000 });
      await client.connectUser(USER, tokenFor('amin'));

      await vi.advanceTimersByTimeAsync(5_000);

      expect(FakeWebSocket.last.frames).toHaveLength(2);
    });
  });

  describe('the connect timeout', () => {
    it('rejects as a WebSocket failure and keeps dialling', async () => {
      vi.useFakeTimers();
      FakeWebSocket.install('refuse');
      const client = newClient();
      client.config.set({ client: { persistUserOnConnectionFailure: true } });
      client.wsConnection.updateConfig({ connectTimeoutMs: 2_000 });
      const outcome = client
        .connectUser(USER, tokenFor('amin'))
        .catch((error: APIError) => error);

      await vi.advanceTimersByTimeAsync(2_000);
      const error = (await outcome) as APIError;

      expect(JSON.parse(error.message)).toEqual({
        code: '',
        isWSFailure: true,
        message: 'initial WS connection could not be established',
        StatusCode: '',
      });
      expect(isWSFailure(error)).toBe(true);

      // The network comes back: the socket that kept dialling connects by itself.
      const dials = FakeWebSocket.instances.length;
      expect(dials).toBeGreaterThan(1);
      FakeWebSocket.behavior = 'accept';
      await vi.advanceTimersByTimeAsync(6_000);

      expect(client.wsConnection.isHealthy).toBe(true);
      await expect(client.wsPromise).resolves.toBeUndefined();
    });

    it('reports a timeout as a WebSocket failure even when the server kept refusing, and keeps dialling', async () => {
      // The socket is still trying: only a refusal it gave up on is not a WebSocket failure.
      vi.useFakeTimers();
      FakeWebSocket.install('open');
      const client = newClient();
      client.config.set({ client: { persistUserOnConnectionFailure: true } });
      client.wsConnection.updateConfig({ connectTimeoutMs: 2_000 });
      const outcome = client
        .connectUser(USER, tokenFor('amin'))
        .catch((error: APIError) => error);

      const refused = new Set<FakeWebSocket>();
      for (let elapsed = 0; elapsed < 2_000; elapsed += 50) {
        await vi.advanceTimersByTimeAsync(50);
        const socket = FakeWebSocket.last;
        if (!refused.has(socket)) {
          refused.add(socket);
          socket.refuse(99, 503, 'try later');
        }
      }
      const error = (await outcome) as APIError;

      expect(JSON.parse(error.message)).toMatchObject({
        isWSFailure: true,
        message: 'initial WS connection could not be established',
      });
      expect(refused.size).toBeGreaterThan(1);

      FakeWebSocket.behavior = 'accept';
      await vi.advanceTimersByTimeAsync(6_000);
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('stops the socket when the user is not kept', async () => {
      vi.useFakeTimers();
      FakeWebSocket.install('refuse');
      const client = newClient();
      client.wsConnection.updateConfig({ connectTimeoutMs: 2_000 });
      const outcome = client.connectUser(USER, tokenFor('amin')).catch(() => 'rejected');

      await vi.advanceTimersByTimeAsync(2_000);
      expect(await outcome).toBe('rejected');
      const dials = FakeWebSocket.instances.length;

      await vi.advanceTimersByTimeAsync(30_000);
      expect(FakeWebSocket.instances).toHaveLength(dials);
      expect(client.user).toBeUndefined();
    });
  });

  describe('disconnect', () => {
    it('closes the socket with 1000 and dials nothing more', async () => {
      vi.useFakeTimers();
      const { client, socket } = await connected();

      await client.disconnectUser();
      await vi.advanceTimersByTimeAsync(60_000);

      expect(socket.closedWith?.code).toBe(1000);
      expect(FakeWebSocket.instances).toHaveLength(1);
      expect(client.wsConnection.isHealthy).toBe(false);
    });

    it('keeps connectUser pending past the connect timeout when closed mid-handshake', async () => {
      // An app that goes to the background mid-handshake and returns later than the timeout.
      vi.useFakeTimers();
      FakeWebSocket.install('open');
      const client = newClient();
      let outcome = 'pending';
      const connecting = client.connectUser(USER, tokenFor('amin'));
      connecting.then(
        () => (outcome = 'resolved'),
        () => (outcome = 'rejected'),
      );
      await vi.advanceTimersByTimeAsync(0);

      await client.closeConnection();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(outcome).toBe('pending');
      expect(client.userId).toBe('amin');

      FakeWebSocket.behavior = 'accept';
      await client.openConnection();
      await expect(connecting).resolves.toMatchObject({ type: 'connection.ok' });
    });

    it('reopens in the same tick as a close that interrupted a connect', async () => {
      FakeWebSocket.install('open');
      const client = newClient();
      const connecting = client.connectUser(USER, tokenFor('amin'));
      await new Promise((resolve) => setTimeout(resolve, 0));
      FakeWebSocket.behavior = 'accept';

      void client.closeConnection();
      void client.openConnection();

      await expect(connecting).resolves.toMatchObject({ type: 'connection.ok' });
      expect(FakeWebSocket.instances).toHaveLength(2);
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('opens a new socket with a new connection id on openConnection', async () => {
      const { client, socket } = await connected();

      await client.closeConnection();
      await client.openConnection();

      expect(FakeWebSocket.last).not.toBe(socket);
      expect(client.connectionIdManager.connectionId).toBe('conn-2');
      expect(client.wsConnection.isHealthy).toBe(true);
    });
  });
});
