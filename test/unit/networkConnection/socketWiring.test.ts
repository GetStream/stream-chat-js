import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StreamChat } from '../../../src';
import { StableWSConnection } from '../../../src/connection';
import { FakeWebSocket, tokenFor } from '../test-utils/FakeWebSocket';
import { markSocketDown, markSocketUp } from '../test-utils/socket';
import type { NetworkStatusReporter } from '../../../src';

const fakeReporter = () => {
  let emit: ((isOnline: boolean) => void) | undefined;
  const reporter: NetworkStatusReporter = (onStatusChange) => {
    emit = onStatusChange;
    return vi.fn();
  };
  return {
    reporter,
    emit: (isOnline: boolean) => {
      if (!emit) throw new Error('reporter was never installed');
      emit(isOnline);
    },
  };
};

/** A client with a live socket, without opening a socket. */
const clientWithSocket = () => {
  const client = new StreamChat('api-key');
  const source = fakeReporter();
  client.networkConnection.setStatusReporter(source.reporter);

  const connection = new StableWSConnection({ wsConnection: client.wsConnection });
  client.wsConnection.connection = connection;

  return { client, connection, source };
};

describe('socket ↔ network wiring', () => {
  describe('usesDefaultWSConnectionNetworkStatusReporter', () => {
    it('is true under the host default that mirrors the socket', () => {
      expect(
        new StreamChat('api-key').networkConnection
          .usesDefaultWSConnectionNetworkStatusReporter,
      ).toBe(true);
    });

    it('is false once another reporter is installed, or the reporter is cleared', () => {
      const client = new StreamChat('api-key');

      client.networkConnection.setStatusReporter(fakeReporter().reporter);
      expect(client.networkConnection.usesDefaultWSConnectionNetworkStatusReporter).toBe(
        false,
      );

      client.networkConnection.setStatusReporter(null);
      expect(client.networkConnection.usesDefaultWSConnectionNetworkStatusReporter).toBe(
        false,
      );
    });
  });

  describe('no window listeners', () => {
    it('the socket registers none — the browser reporter is the only place that touches window', () => {
      const addEventListener = vi.fn();
      vi.stubGlobal('window', { addEventListener, removeEventListener: vi.fn() });

      const client = new StreamChat('api-key');
      new StableWSConnection({ wsConnection: client.wsConnection });

      const networkListeners = addEventListener.mock.calls.filter(([type]) =>
        ['online', 'offline'].includes(type as string),
      );
      expect(networkListeners).toHaveLength(0);

      vi.unstubAllGlobals();
    });
  });

  describe('reacting to the network', () => {
    /** A client connected through a fake `WebSocket`, with a reporter the test drives. */
    const connectedClient = async () => {
      vi.useFakeTimers();
      FakeWebSocket.install();
      const client = new StreamChat('api-key', {
        client: { allowServerSideConnect: true },
      });
      const source = fakeReporter();
      client.networkConnection.setStatusReporter(source.reporter);
      await client.connectUser({ id: 'amin' }, tokenFor('amin'));
      return { client, socket: FakeWebSocket.last, source };
    };

    afterEach(() => {
      vi.useRealTimers();
    });

    it('does not dial again merely because the network is reported up', async () => {
      const { client, source } = await connectedClient();

      source.emit(true);
      await vi.advanceTimersByTimeAsync(5_000);

      expect(FakeWebSocket.instances).toHaveLength(1);
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('keeps a socket that still answers when the network is reported offline', async () => {
      // A resumed page can be told `offline` after the fact, with no `online` to follow: the socket
      // is asked before it is given up.
      const { client, socket, source } = await connectedClient();

      source.emit(false);
      await vi.advanceTimersByTimeAsync(3_000);

      expect(client.wsConnection.isHealthy).toBe(true);
      expect(FakeWebSocket.last).toBe(socket);
    });

    it('takes down a socket that no longer answers, and dials nothing while offline', async () => {
      const { client, source } = await connectedClient();
      FakeWebSocket.answersPings = false;

      source.emit(false);
      await vi.advanceTimersByTimeAsync(3_000);
      expect(client.wsConnection.isHealthy).toBe(false);
      expect(client.connectionIdManager.connectionId).toBeUndefined();

      await vi.advanceTimersByTimeAsync(60_000);
      expect(FakeWebSocket.instances).toHaveLength(1);
    });

    it('dials at once when the network returns and the socket is down', async () => {
      const { client, source } = await connectedClient();
      FakeWebSocket.answersPings = false;
      source.emit(false);
      await vi.advanceTimersByTimeAsync(3_000);
      FakeWebSocket.answersPings = true;

      source.emit(true);
      // A fresh network is the one moment an immediate retry is likely to succeed.
      await vi.advanceTimersByTimeAsync(20);

      expect(FakeWebSocket.instances).toHaveLength(2);
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('keeps dialling when the network is reported offline while the socket is down', async () => {
      // Only a live connection is checked on "offline": a wrong report must not stop the redials.
      const { client, socket, source } = await connectedClient();
      FakeWebSocket.behavior = 'refuse';

      socket.drop();
      source.emit(false);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(FakeWebSocket.instances.length).toBeGreaterThan(2);

      FakeWebSocket.behavior = 'accept';
      await vi.advanceTimersByTimeAsync(10_000);
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('connects although the network is reported offline', async () => {
      // An accelerator, not a precondition: `navigator.onLine` and NetInfo are wrong at times.
      vi.useFakeTimers();
      FakeWebSocket.install();
      const client = new StreamChat('api-key', {
        client: { allowServerSideConnect: true },
      });
      const source = fakeReporter();
      client.networkConnection.setStatusReporter(source.reporter);
      source.emit(false);

      await client.connectUser({ id: 'amin' }, tokenFor('amin'));

      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('still works through the deprecated DOM-shaped entry point React Native calls', async () => {
      const { client } = await connectedClient();
      FakeWebSocket.answersPings = false;
      const connection = client.wsConnection.connection as StableWSConnection;

      connection.onlineStatusChanged({ type: 'offline' } as Event);
      await vi.advanceTimersByTimeAsync(3_000);

      expect(connection.isHealthy).toBe(false);
    });
  });

  describe('publishing into client.wsConnection.state', () => {
    let client: StreamChat;
    let connection: StableWSConnection;

    beforeEach(() => {
      ({ client, connection } = clientWithSocket());
    });

    it('reports going up', () => {
      markSocketUp(connection);

      const state = client.wsConnection.state.getLatestValue();
      expect(state.isHealthy).toBe(true);
      expect(state.lastHealthyAt).toBeInstanceOf(Date);
    });

    it('reports going down after disconnect(), which dispatches no event at all', async () => {
      // The case the store exists for: `closeConnection()` calls `disconnect()`, which dispatches
      // nothing while the store still tells the truth.
      FakeWebSocket.install();
      const client = new StreamChat('api-key', {
        client: { allowServerSideConnect: true },
      });
      await client.connectUser({ id: 'amin' }, tokenFor('amin'));

      const onEvent = vi.fn();
      client.on('connection.changed', onEvent);

      await client.wsConnection.connection?.disconnect(0);

      expect(client.wsConnection.state.getLatestValue().isHealthy).toBe(false);
      expect(client.wsConnection.state.getLatestValue().lastUnhealthyAt).toBeInstanceOf(
        Date,
      );
      expect(onEvent).not.toHaveBeenCalled();
    });

    it('clears the connection id when going down', () => {
      // The id is dead the moment the socket is. This object outlives every socket it wraps, so if
      // it did not clear here nothing would, and `api-client` would keep sending a closed id.
      markSocketUp(connection, 'conn-2');
      expect(client.connectionIdManager.connectionId).toBe('conn-2');

      markSocketDown(connection);

      expect(client.connectionIdManager.connectionId).toBeUndefined();
    });

    it('does not stamp a timestamp for a repeated identical status', () => {
      markSocketUp(connection);
      const first = client.wsConnection.state.getLatestValue().lastHealthyAt;

      markSocketUp(connection);

      expect(client.wsConnection.state.getLatestValue().lastHealthyAt).toBe(first);
    });

    it('publishes a drop immediately, with nothing deferred behind it', () => {
      vi.useFakeTimers();
      try {
        markSocketUp(connection);
        const onEvent = vi.fn();
        client.on('connection.changed', onEvent);

        markSocketDown(connection);

        // The store is the only description of the status, and it carries the raw edge. The socket
        // used to also announce the drop five seconds later, off a timer that outlived the socket
        // that armed it; sitting on a drop to avoid strobing a banner is now the UI's own decision.
        expect(client.wsConnection.state.getLatestValue().isHealthy).toBe(false);

        vi.advanceTimersByTime(60_000);
        expect(onEvent).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
