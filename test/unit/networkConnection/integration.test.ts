import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StreamChat } from '../../../src';
import { FakeWebSocket, tokenFor } from '../test-utils/FakeWebSocket';
import type { NetworkStatusReporter } from '../../../src';

/**
 * The whole chain, through public API only: an integrator-supplied registration function reports the
 * device's network, and the WebSocket reacts.
 *
 * Deliberately no DOM anywhere — no `window.addEventListener`, no `window.dispatchEvent`, no
 * synthesized `Event`. That is the point of the feature: before it, the only way to tell the SDK about
 * the network was to fake a browser event at a private member, which is what React Native does today.
 *
 * The pieces are unit-tested next door. What is proven here is that they compose, and — in the last
 * block — that the socket does not become *dependent* on the new signal.
 */

/** An integrator's registration function, of the shape a platform API would be wrapped in. */
const platformListener = () => {
  const unsubscribe = vi.fn();
  let report: ((isOnline: boolean) => void) | undefined;
  const reporter: NetworkStatusReporter = (onStatusChange) => {
    report = onStatusChange;
    return unsubscribe;
  };
  return {
    reporter,
    unsubscribe,
    report: (isOnline: boolean) => {
      if (!report) throw new Error('the reporter was never installed');
      report(isOnline);
    },
  };
};

/** A client connected through a fake `WebSocket`. */
const clientWithSocket = async (
  configure: (client: StreamChat) => void = () => undefined,
) => {
  vi.useFakeTimers();
  FakeWebSocket.install();
  const client = new StreamChat('api-key-e2e', {
    client: { allowServerSideConnect: true },
  });
  configure(client);
  await client.connectUser({ id: 'amin' }, tokenFor('amin'));
  return { client, socket: FakeWebSocket.last };
};

describe('network connection, end to end', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('a reporter supplied through declarative configuration', () => {
    it('carries the device going offline and back through to a reconnect', async () => {
      const platform = platformListener();
      // The supported route in: no setter call, no private member, no DOM event.
      const { client } = await clientWithSocket((configuring) =>
        configuring.config.set({
          client: { networkConnection: { statusReporter: platform.reporter } },
        }),
      );

      // Nothing has been reported yet, so the network is *unknown* rather than online.
      expect(client.networkConnection.isOnline).toBeUndefined();
      expect(client.wsConnection.isHealthy).toBe(true);

      // The network goes, and the socket with it.
      FakeWebSocket.answersPings = false;
      platform.report(false);
      expect(client.networkConnection.isOnline).toBe(false);

      // The socket is found dead off the device's report, by asking it, without waiting for its
      // own 35s connection check to notice. Nothing is dialled while the device is offline.
      await vi.advanceTimersByTimeAsync(3_000);
      expect(client.wsConnection.isHealthy).toBe(false);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(FakeWebSocket.instances).toHaveLength(1);

      FakeWebSocket.answersPings = true;
      platform.report(true);

      expect(client.networkConnection.isOnline).toBe(true);
      // A network that has just returned is the one moment an immediate retry is worth making.
      await vi.advanceTimersByTimeAsync(20);
      expect(FakeWebSocket.instances).toHaveLength(2);
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('leaves a healthy socket alone when the device network returns', async () => {
      const platform = platformListener();
      const { client } = await clientWithSocket((configuring) =>
        configuring.config.set({
          client: { networkConnection: { statusReporter: platform.reporter } },
        }),
      );

      platform.report(true);
      await vi.advanceTimersByTimeAsync(5_000);

      expect(FakeWebSocket.instances).toHaveLength(1);
      expect(client.wsConnection.isHealthy).toBe(true);
    });

    it('releases the platform listener when the client tears its subscriptions down', () => {
      const client = new StreamChat('api-key-teardown');
      const platform = platformListener();
      client.config.set({
        client: { networkConnection: { statusReporter: platform.reporter } },
      });

      // No `registerSubscriptions()` here: the client's constructor already made the one reference,
      // and `WithSubscriptions` is ref-counted — an extra register would take the count to two and
      // leave the platform listener installed after a single unregister.
      client.networkConnection.unregisterSubscriptions();

      expect(platform.unsubscribe).toHaveBeenCalled();
    });
  });

  describe('setStatus, the migration target for React Native', () => {
    it('reaches the socket the same way a reporter does', async () => {
      // No reporter at all here. This is the replacement for reaching into
      // `client.wsConnection.onlineStatusChanged` with a synthesized DOM event.
      const { client } = await clientWithSocket((configuring) =>
        configuring.networkConnection.setStatusReporter(null),
      );
      FakeWebSocket.answersPings = false;

      client.networkConnection.setStatus(false);
      await vi.advanceTimersByTimeAsync(3_000);
      expect(client.wsConnection.isHealthy).toBe(false);

      FakeWebSocket.answersPings = true;
      client.networkConnection.setStatus(true);
      await vi.advanceTimersByTimeAsync(20);
      expect(client.wsConnection.isHealthy).toBe(true);
    });
  });

  describe('with no reporter supplied, the socket-derived stand-in takes over', () => {
    it('keeps the network unknown until the socket has been up once', () => {
      const client = new StreamChat('api-key-e2e');

      expect(client.networkConnection.isOnline).toBeUndefined();
      expect(client.networkConnection.state.getLatestValue()).toEqual({
        isOnline: undefined,
        lastOnlineAt: null,
        lastOfflineAt: null,
      });
    });

    it('drops and recovers the socket exactly as it would without this feature', async () => {
      const { client, socket } = await clientWithSocket();
      const published: (boolean | undefined)[] = [];
      client.wsConnection.state.subscribeWithSelector(
        ({ isHealthy }) => ({ isHealthy }),
        ({ isHealthy }) => published.push(isHealthy),
      );
      published.length = 0;

      socket.drop();
      // The stand-in says "offline" now, which only repeats that the socket is down. Passed on to
      // the socket it would hold the redial for an `online` that only this redial can bring.
      expect(client.networkConnection.isOnline).toBe(false);
      await vi.advanceTimersByTimeAsync(1_000);

      // Every transition, as it happens. There is no delayed announcement to wait out any more: a UI
      // that wants to sit on a drop debounces its own rendering.
      expect(published).toEqual([false, true]);
      expect(client.wsConnection.isHealthy).toBe(true);
      // The stand-in follows the socket once it has been up, which is all it can honestly say.
      expect(client.networkConnection.isOnline).toBe(true);
    });

    it('still notices a dead socket on its own connection check', async () => {
      // The guard that matters: an unknown network must not read as offline *or* keep the socket
      // from tearing itself down. This is the recovery path that exists with or without a reporter.
      const { client, socket } = await clientWithSocket();
      FakeWebSocket.answersPings = false;

      await vi.advanceTimersByTimeAsync(37_000);

      expect(client.wsConnection.state.getLatestValue().lastUnhealthyAt).toBeInstanceOf(
        Date,
      );
      expect(FakeWebSocket.last).not.toBe(socket);
    });
  });
});
