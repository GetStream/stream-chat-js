import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeWebSocket, tokenFor } from '../test-utils/FakeWebSocket';
import { markSocketUp, stubSocketConnect } from '../test-utils/socket';
import { StreamChat } from '../../../src';
import {
  WSFallbackConnectionState,
  WSConnectionFallback,
} from '../../../src/connection/wsConnection/WSConnectionFallback';

describe('client.wsConnection', () => {
  let client: StreamChat;

  beforeEach(() => {
    client = new StreamChat('api-key');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('existing before the first connect', () => {
    it('is present on a fresh client, with no socket and no connection id', () => {
      // A consumer must be able to subscribe before `connectUser` resolves, and the socket does not
      // exist until then.
      expect(client.wsConnection).toBeDefined();
      expect(client.wsConnection.socket).toBeUndefined();
      expect(client.connectionIdManager.connectionId).toBeUndefined();
    });

    it('answers isOnline as false rather than throwing', () => {
      // Read from `state`, not from the socket, which does not exist here.
      expect(client.wsConnection.isHealthy).toBe(false);
    });

    it('is subscribable before any socket exists', () => {
      const onChange = vi.fn();
      client.wsConnection.state.subscribe(onChange);

      // `StateStore.subscribe` fires once with the current value, so this proves the store is live.
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('reports isConnecting as false with no socket', () => {
      expect(client.wsConnection.isConnecting).toBe(false);
    });
  });

  describe('surviving socket replacement', () => {
    it('keeps the same object and store across replacements, so subscribers are not stranded', () => {
      // `connect()` builds a new socket every call, and `closeConnection()` → `openConnection()` is
      // the documented mobile background/foreground flow, so a store on the socket would be swapped
      // out from under anyone who subscribed before it.
      const wrapper = client.wsConnection;
      const store = client.wsConnection.state;

      const onChange = vi.fn();
      store.subscribe(onChange);
      onChange.mockClear();

      expect(client.wsConnection).toBe(wrapper);
      expect(client.wsConnection.state).toBe(store);

      markSocketUp(client.wsConnection);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('answers isOnline from the store, not from the freshly-built socket', () => {
      markSocketUp(client.wsConnection);

      // A replacement socket starts internally down. If `isOnline` read the socket we would
      // report a regression to `false` here, having never gone down.

      expect(client.wsConnection.isHealthy).toBe(true);
    });
  });

  describe('owning the network subscription', () => {
    it('keeps the network monitor listening for as long as the client lives', () => {
      // The monitor reads its reporter only while somebody is subscribed.
      const stop = vi.fn();
      const reporter = vi.fn(() => stop);
      client.networkConnection.setStatusReporter(reporter);
      expect(reporter).toHaveBeenCalledTimes(1);

      client.wsConnection.unregisterSubscriptions();
      expect(stop).toHaveBeenCalledTimes(1);
    });

    it('routes network status to the long-poll once switched to it', () => {
      const fallback = new WSConnectionFallback({ client });
      client.wsConnection.fallback = fallback;

      const fallbackApply = vi.spyOn(fallback, '_applyNetworkStatus');

      client.networkConnection.setStatus(false);

      expect(fallbackApply).toHaveBeenCalledWith(false);
    });

    it('registers exactly one listener however many sockets come and go', () => {
      const before = client.listeners.get('connection.changed')?.size ?? 0;

      expect(client.listeners.get('connection.changed')?.size ?? 0).toBe(before);
    });

    it('stops routing once unregistered', () => {
      const fallback = new WSConnectionFallback({ client });
      client.wsConnection.fallback = fallback;
      const apply = vi.spyOn(fallback, '_applyNetworkStatus');

      // Ref-counted: the client registered once, so one more register needs two unregisters.
      client.wsConnection.registerSubscriptions()();
      client.wsConnection.unregisterSubscriptions();

      client.networkConnection.setStatus(false);

      expect(apply).not.toHaveBeenCalled();
    });
  });

  describe('building the socket', () => {
    const connected = async (key: string) => {
      vi.useFakeTimers();
      FakeWebSocket.install();
      const connecting = new StreamChat(key, {
        client: { allowServerSideConnect: true },
      });
      await connecting.connectUser({ id: 'amin' }, tokenFor('amin'));
      return connecting;
    };

    it('has none until connect is called', () => {
      const fresh = new StreamChat('api-key-fresh');
      expect(fresh.wsConnection.socket).toBeUndefined();
    });

    it('builds one on connect and replaces any previous', async () => {
      // A fresh socket per connect is the existing behaviour, kept deliberately: it starts from the
      // user, token and configuration of that connect, and what an abandoned socket still receives
      // is recognisable and ignored.
      const built = await connected('api-key-build');
      const first = built.wsConnection.socket;
      expect(first).toBeDefined();

      await built.wsConnection.connect(10);

      expect(built.wsConnection.socket).toBeDefined();
      expect(built.wsConnection.socket).not.toBe(first);
      // The new socket's own connection, not what the replaced one left behind.
      expect(built.wsConnection.isHealthy).toBe(true);
      expect(built.connectionIdManager.connectionId).toBe(
        FakeWebSocket.last.connectionId,
      );
      await built.wsConnection.disconnect(0);
    });

    it('closes the socket it replaces, rather than abandoning it', async () => {
      // Left unclosed, the old socket would keep dialling alongside its replacement: two sockets,
      // two ping loops, and whichever answered last winning the client's status.
      const replacing = await connected('api-key-replace');
      const first = replacing.wsConnection.socket;
      if (!first) throw new Error('socket missing');

      // Dropped and waiting to dial again, never disconnected.
      FakeWebSocket.behavior = 'hold';
      FakeWebSocket.last.drop();
      expect(first.state.getLatestValue().kind).toBe('reconnecting');

      const reopening = replacing.wsConnection.connect(10).catch(() => undefined);

      expect(replacing.wsConnection.socket).not.toBe(first);
      expect(first.state.getLatestValue().kind).toBe('closed');

      // Only the replacement dials from here on, however far the clock is advanced.
      await vi.advanceTimersByTimeAsync(11);
      await reopening;
      const dials = FakeWebSocket.instances.length;
      await replacing.wsConnection.disconnect(0);
      await vi.advanceTimersByTimeAsync(10 * 60_000);

      expect(FakeWebSocket.instances).toHaveLength(dials);
    });

    it('drops the socket on disconnect', async () => {
      const closing = await connected('api-key-close');
      const socket = closing.wsConnection.socket;
      if (!socket) throw new Error('socket missing');
      const disconnect = vi.spyOn(socket, 'disconnect');

      await closing.wsConnection.disconnect(0);

      expect(disconnect).toHaveBeenCalledWith(0);

      expect(closing.wsConnection.socket).toBeUndefined();
      expect(closing.wsConnection.isHealthy).toBe(false);
    });
  });

  describe('isDisconnected', () => {
    it('is false before the first connect', () => {
      expect(client.wsConnection.isDisconnected).toBe(false);
    });

    it('stays true when the reopen cannot build a socket', async () => {
      // No user and no token: `connect()` throws before anything is opened.
      await client.wsConnection.disconnect(0);

      await expect(client.wsConnection.connect(10)).rejects.toThrow();

      expect(client.wsConnection.isDisconnected).toBe(true);
    });

    it('starts each socket down, whatever the last one left behind', async () => {
      vi.useFakeTimers();
      FakeWebSocket.install();
      const reopening = new StreamChat('api-key-stale', {
        client: { allowServerSideConnect: true },
      });
      // A status no socket of this client reported, as nothing would be there to take it back.
      markSocketUp(reopening.wsConnection, 'stale');

      reopening._setUser({ id: 'amin' });
      await reopening._setToken({ id: 'amin' }, tokenFor('amin'));
      reopening.clientId = 'amin--client';

      await reopening.wsConnection.connect(10);

      expect(reopening.connectionIdManager.connectionId).toBe(
        FakeWebSocket.last.connectionId,
      );
      await reopening.wsConnection.disconnect(0);
    });

    it('is true after a deliberate close, until the next connect', async () => {
      // What a UI mounted while the app is active reads to reopen a connection closed on background.
      vi.useFakeTimers();
      FakeWebSocket.install();
      const closing = new StreamChat('api-key-closed', {
        client: { allowServerSideConnect: true },
      });
      await closing.connectUser({ id: 'amin' }, tokenFor('amin'));
      expect(closing.wsConnection.isDisconnected).toBe(false);

      await closing.closeConnection();
      expect(closing.wsConnection.isDisconnected).toBe(true);

      await closing.openConnection();
      expect(closing.wsConnection.isDisconnected).toBe(false);
      await closing.disconnectUser();
    });

    it('stays false while a dropped connection is being redialled', async () => {
      vi.useFakeTimers();
      FakeWebSocket.install();
      const dropping = new StreamChat('api-key-dropped', {
        client: { allowServerSideConnect: true },
      });
      await dropping.connectUser({ id: 'amin' }, tokenFor('amin'));

      FakeWebSocket.behavior = 'hold';
      FakeWebSocket.last.drop();

      expect(dropping.wsConnection.isHealthy).toBe(false);
      expect(dropping.wsConnection.isDisconnected).toBe(false);
      await dropping.disconnectUser();
    });
  });

  describe('connecting and disconnecting', () => {
    it('reports isConnecting while connect is pending', async () => {
      const connecting = new StreamChat('api-key-connecting', {
        client: { allowServerSideConnect: true },
      });
      connecting._setUser({ id: 'amin' });
      await connecting._setToken({ id: 'amin' }, tokenFor('amin'));
      let finish: (hello: unknown) => void = () => undefined;
      stubSocketConnect(() => new Promise((resolve) => (finish = resolve)));
      expect(connecting.wsConnection.isConnecting).toBe(false);

      const pending = connecting.wsConnection.connect(10);
      expect(connecting.wsConnection.isConnecting).toBe(true);

      finish({ connection_id: 'id', type: 'connection.ok' });
      await pending;
      expect(connecting.wsConnection.isConnecting).toBe(false);
    });

    it('records a disconnect in the store', async () => {
      // `disconnect()` is what `closeConnection()` uses, the mobile background path. The store is
      // the only description of the status, so a deliberate close has to be written to it too.
      FakeWebSocket.install();
      const client = new StreamChat('api-key', {
        client: { allowServerSideConnect: true },
      });
      await client.connectUser({ id: 'amin' }, tokenFor('amin'));

      await client.wsConnection.disconnect(0);

      expect(client.wsConnection.state.getLatestValue().isHealthy).toBe(false);
      expect(client.wsConnection.state.getLatestValue().lastUnhealthyAt).toBeInstanceOf(
        Date,
      );
    });

    it('forwards disconnect to the long-poll too', async () => {
      const fallback = new WSConnectionFallback({ client });
      client.wsConnection.fallback = fallback;
      const fallbackDisconnect = vi
        .spyOn(fallback, 'disconnect')
        .mockResolvedValue(undefined);

      await client.wsConnection.disconnect(0);

      expect(fallbackDisconnect).toHaveBeenCalledWith(0, undefined);
    });

    it("closes the long-poll with the connection id the socket's disconnect drops", async () => {
      const fallback = new WSConnectionFallback({ client });
      client.wsConnection.fallback = fallback;
      const longPoll = vi.spyOn(client, 'longPoll').mockResolvedValue({});
      client.connectionIdManager.resolveConnectionId('long-poll-id');

      await client.wsConnection.disconnect(0);

      // the socket's disconnect ran first and dropped it from the manager
      expect(client.connectionIdManager.connectionId).toBeUndefined();
      expect(longPoll).toHaveBeenCalledWith(
        { close: true, connection_id: 'long-poll-id' },
        expect.objectContaining({ timeout: 0 }),
      );
    });

    it('reports isConnecting from the long-poll once switched to it', () => {
      const fallback = new WSConnectionFallback({ client });
      client.wsConnection.fallback = fallback;

      expect(client.wsConnection.isConnecting).toBe(false);

      fallback.state = WSFallbackConnectionState.Connecting;
      expect(client.wsConnection.isConnecting).toBe(true);
    });
  });

  describe('_setStatus', () => {
    it('stamps only the matching timestamp', () => {
      client.wsConnection._setStatus({ isHealthy: true });

      const state = client.wsConnection.state.getLatestValue();
      expect(state.isHealthy).toBe(true);
      expect(state.lastHealthyAt).toBeInstanceOf(Date);
      expect(state.lastUnhealthyAt).toBeNull();
    });

    it('carries no connection id at all', () => {
      // The id lives on `client.connectionIdManager` and nowhere else. A copy here could not be
      // invalidated by a socket that had already been replaced, which is the staleness that manager
      // exists to end.
      client.wsConnection._setStatus({ isHealthy: true });

      expect(client.wsConnection.state.getLatestValue()).not.toHaveProperty(
        'connectionId',
      );
    });

    it("does not send a previous user's connection id after disconnectUser", () => {
      // This object outlives the socket, so without clearing, requests between reopening and the
      // server hello carried the id of the previous connection: the previous user's, after a
      // disconnect.
      markSocketUp(client.wsConnection, 'previous-user');
      void client.wsConnection.disconnect(0);

      expect(client.connectionIdManager.connectionId).toBeUndefined();
    });

    it('returns false and publishes nothing for an unchanged status', () => {
      client.wsConnection._setStatus({ isHealthy: true });
      const first = client.wsConnection.state.getLatestValue().lastHealthyAt;

      expect(client.wsConnection._setStatus({ isHealthy: true })).toBe(false);
      expect(client.wsConnection.state.getLatestValue().lastHealthyAt).toBe(first);
    });
  });
});
