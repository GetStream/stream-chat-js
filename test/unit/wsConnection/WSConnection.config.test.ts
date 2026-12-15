import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StreamChat } from '../../../src/client';
import { chatLoggerSystem } from '../../../src/logger';
import { StableWSConnection } from '../../../src/connection';
import { DEFAULT_WS_CONNECTION_CONFIG } from '../../../src/connection';
import { FakeWebSocket, tokenFor } from '../test-utils/FakeWebSocket';
import { markSocketDown, markSocketUp } from '../test-utils/socket';

describe('client.wsConnection configuration', () => {
  let client: StreamChat;

  beforeEach(() => {
    client = new StreamChat('api-key-ws-config');
  });

  describe('defaults', () => {
    it('carries the exact timings release-v10 used', () => {
      // Literals on purpose, not the constants — asserting `X === X` would let a value change
      // through, and these five *are* the contract. Centralizing them was meant to make them
      // findable, not to be an opportunity to retune them. Change one only deliberately, and expect
      // this test to be the thing that asks whether you meant to.
      expect(client.wsConnection.config.connectTimeoutMs).toBe(15000);
      expect(client.wsConnection.config.pingIntervalMs).toBe(25000);
      expect(client.wsConnection.config.healthCheckGracePeriodMs).toBe(10000);
      expect(DEFAULT_WS_CONNECTION_CONFIG.offlineNotificationDisplayDelayMs).toBe(5000);
    });

    it('resolves the package defaults', () => {
      // Every field listed, including the `undefined` ones: Vitest's `toEqual` treats an
      // `undefined` property as absent, so omitting them here would silently stop covering them.
      expect(client.wsConnection.config).toEqual({
        connectTimeoutMs: 15_000,
        enableWSFallback: false,
        pingIntervalMs: 25_000,
        healthCheckGracePeriodMs: 10_000,
        offlineNotificationDisplayDelayMs: 5_000,
        urlParams: undefined,
        connection: undefined,
      });
      expect(Object.keys(client.wsConnection.config)).toHaveLength(7);
    });
  });

  describe('the timings a socket is built with', () => {
    const connect = async (configure: (client: StreamChat) => void) => {
      vi.useFakeTimers();
      FakeWebSocket.install();
      const connecting = new StreamChat('api-key-ws-timing', {
        client: { allowServerSideConnect: true },
      });
      configure(connecting);
      await connecting.connectUser({ id: 'amin' }, tokenFor('amin'));
      return { client: connecting, socket: FakeWebSocket.last };
    };

    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps the 25s ping / 35s connection check pair by default', async () => {
      const { client: live, socket } = await connect(() => undefined);
      FakeWebSocket.answersPings = false;

      await vi.advanceTimersByTimeAsync(25_000);
      expect(socket.frames).toHaveLength(2);

      await vi.advanceTimersByTimeAsync(9_000);
      expect(live.wsConnection.isHealthy).toBe(true);
      await vi.advanceTimersByTimeAsync(3_000);
      expect(FakeWebSocket.last).not.toBe(socket);
    });

    it('moves the connection check when the ping interval changes', async () => {
      // Downward, because 25s is the ceiling as well as the default.
      const { client: live, socket } = await connect((configuring) =>
        configuring.config.set({ client: { wsConnection: { pingIntervalMs: 10_000 } } }),
      );
      FakeWebSocket.answersPings = false;

      await vi.advanceTimersByTimeAsync(19_000);
      expect(live.wsConnection.isHealthy).toBe(true);
      await vi.advanceTimersByTimeAsync(3_000);
      expect(FakeWebSocket.last).not.toBe(socket);
    });

    it('lets the grace period be widened without touching the ping interval', async () => {
      const { client: live, socket } = await connect((configuring) =>
        configuring.wsConnection.updateConfig({ healthCheckGracePeriodMs: 30_000 }),
      );
      FakeWebSocket.answersPings = false;

      await vi.advanceTimersByTimeAsync(25_000);
      expect(socket.frames).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(28_000);
      expect(live.wsConnection.isHealthy).toBe(true);
      await vi.advanceTimersByTimeAsync(4_000);
      expect(FakeWebSocket.last).not.toBe(socket);
    });

    it('reaches the next connection, not a socket that is already open', async () => {
      const { client: live, socket } = await connect(() => undefined);

      live.wsConnection.updateConfig({ pingIntervalMs: 5_000 });
      await vi.advanceTimersByTimeAsync(6_000);
      expect(socket.frames).toHaveLength(1);

      await live.closeConnection();
      await live.openConnection();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(FakeWebSocket.last.frames).toHaveLength(2);
    });
  });

  describe('what is deliberately not configurable', () => {
    it('exposes every WebSocket input that was already reachable, and nothing invented', () => {
      // The line this draws: everything the socket is built from is here, plus the one value it
      // does not read. `offlineNotificationDisplayDelayMs` is the deliberate exception: nothing here
      // acts on it, and it is declared so the UI SDKs share one value. `enableWSFallback` is read by
      // `client.wsConnection.connect()`, which decides whether to fall back. The `WebSocket`
      // constructor is not here: `@stream-io/ws` opens the global one.
      expect(Object.keys(client.wsConnection.config).sort()).toEqual([
        'connectTimeoutMs',
        'connection',
        'enableWSFallback',
        'healthCheckGracePeriodMs',
        'offlineNotificationDisplayDelayMs',
        'pingIntervalMs',
        'urlParams',
      ]);
    });
  });

  describe('bounds', () => {
    let warnings: string[];

    beforeEach(() => {
      warnings = [];
      // A sink rather than a spy on the logger: `withExtraTags()` returns a new object, so a spy on
      // the base logger's `warn` never sees the call.
      chatLoggerSystem.configureLoggers({
        client: {
          level: 'warn',
          sink: (level, message) => {
            if (level === 'warn') warnings.push(String(message));
          },
        },
      });
    });

    afterEach(() => {
      chatLoggerSystem.restoreDefaults();
    });

    it('refuses to raise the ping interval above the default, warning once', () => {
      // The cap *is* the default, so this setting can only ever ping more often, never less — a
      // slower ping risks the connection being closed for idleness.
      const capped = new StreamChat('api-key-ws-cap');

      capped.config.set({ client: { wsConnection: { pingIntervalMs: 60_000 } } });

      expect(capped.wsConnection.config.pingIntervalMs).toBe(25_000);
      // Once, not once per derivation — configuration is re-derived more than once at construction
      // alone, and a repeated warning for one bad value is noise.
      expect(warnings.filter((m) => m.includes('pingIntervalMs'))).toHaveLength(1);
    });

    it('floors the ping interval, so a few-millisecond interval cannot flood the server', () => {
      client.wsConnection.updateConfig({ pingIntervalMs: 5 });

      expect(client.wsConnection.config.pingIntervalMs).toBe(1_000);
    });

    it('floors the health-check grace period, which at zero kills a healthy socket', () => {
      // A grace period of zero puts the connection check exactly on the moment the next ping is due, so the socket
      // declares itself dead on a working connection and does it again after every reconnect.
      client.wsConnection.updateConfig({ healthCheckGracePeriodMs: 0 });

      expect(client.wsConnection.config.healthCheckGracePeriodMs).toBe(1_000);
    });

    it('treats a non-finite value as out of range rather than passing it to setTimeout', () => {
      // `setTimeout(fn, NaN)` fires immediately, so an unclamped NaN would spin rather than fail.
      client.wsConnection.updateConfig({ pingIntervalMs: Number.NaN });

      expect(client.wsConnection.config.pingIntervalMs).toBe(1_000);
    });

    it('leaves a small connectTimeoutMs alone, which the tests rely on', () => {
      client.wsConnection.updateConfig({ connectTimeoutMs: 20 });

      expect(client.wsConnection.config.connectTimeoutMs).toBe(20);
    });

    it('floors connectTimeoutMs above zero, which the socket would read as no limit', () => {
      client.wsConnection.updateConfig({ connectTimeoutMs: 0 });

      expect(client.wsConnection.config.connectTimeoutMs).toBe(1);
    });

    it('floors the offline notification delay at zero', () => {
      // Zero is legitimate — hold nothing back — so the floor only rejects a negative delay.
      client.config.set({
        client: { wsConnection: { offlineNotificationDisplayDelayMs: -1 } },
      });

      expect(client.wsConnection.config.offlineNotificationDisplayDelayMs).toBe(0);
    });

    it('accepts zero unchanged', () => {
      client.config.set({
        client: { wsConnection: { offlineNotificationDisplayDelayMs: 0 } },
      });

      expect(client.wsConnection.config.offlineNotificationDisplayDelayMs).toBe(0);
    });
  });

  describe('the going-offline announce delay', () => {
    it('is advice for the UI and nothing this package waits on', () => {
      // The socket used to sit on a drop for this long before announcing it, so a brief flap did not
      // strobe a "connection lost" banner. That is a presentation decision, and the timer that
      // implemented it outlived the socket that armed it. The constant stays exported so the UI SDKs
      // debounce by the same amount; the status itself is published the moment it changes.
      vi.useFakeTimers();
      try {
        const socket = new StableWSConnection({ wsConnection: client.wsConnection });
        markSocketUp(socket);
        const dispatch = vi.spyOn(client, 'dispatchEvent');

        markSocketDown(socket);

        expect(client.wsConnection.state.getLatestValue().isHealthy).toBe(false);
        vi.advanceTimersByTime(
          DEFAULT_WS_CONNECTION_CONFIG.offlineNotificationDisplayDelayMs * 2,
        );
        expect(dispatch).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('declarative routing', () => {
    it('applies a slice given at construction', () => {
      const configured = new StreamChat('api-key-ws-declarative');
      configured.config.set({ client: { wsConnection: { connectTimeoutMs: 3_000 } } });

      expect(configured.wsConnection.config.connectTimeoutMs).toBe(3_000);
      // Untouched fields keep their defaults — this is a derivation from defaults plus the slice,
      // not a replacement of the whole config.
      expect(configured.wsConnection.config.pingIntervalMs).toBe(25_000);
    });

    it('restores the defaults on reset', () => {
      client.config.set({ client: { wsConnection: { connectTimeoutMs: 3_000 } } });
      expect(client.wsConnection.config.connectTimeoutMs).toBe(3_000);

      client.config.reset('client');

      expect(client.wsConnection.config.connectTimeoutMs).toBe(15_000);
    });
  });
});
