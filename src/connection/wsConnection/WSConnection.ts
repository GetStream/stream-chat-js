import { StateStore } from '@stream-io/state-store';
import { CoordinatorSocket, CoordinatorSocketError } from '@stream-io/ws/coordinator';
import { WithSubscriptions } from '../../utils/WithSubscriptions';
import { toWSConnectError } from './connectError';
import { WSConnectionFallback } from './WSConnectionFallback';
import { isWSFailure } from '../../errors';
import { ConfigController } from '../../configuration/ConfigController';
import { chatLoggerSystem } from '../../logger';
import {
  clampWSConnectionConfig,
  DEFAULT_WS_CONNECTION_CONFIG,
  WS_CONNECTION_CONFIG_BOUNDS,
} from './config';
import type {
  CoordinatorSocketConfig,
  CoordinatorSocketState,
} from '@stream-io/ws/coordinator';
import type { WSConnectionConfig, WSConnectionState } from './types';
import type { StreamChat } from '../../client';
import type { APIError } from '../../errors';
import type {
  ConnectAPIResponse,
  ConnectionOpen,
  Event as StreamEvent,
} from '../../types';
import type { Unsubscribe } from '@stream-io/state-store';

const logger = chatLoggerSystem.getLogger('client');
/** The socket's own logger, and that of what this class does on its behalf. */
const socketLogger = chatLoggerSystem.getLogger('connection');

type SocketUser = Exclude<CoordinatorSocketConfig['user'], (...args: never[]) => unknown>;

/**
 * This client's WebSocket: `client.wsConnection` is created once with the client, so `state` can be
 * subscribed to for its whole lifetime, before `connectUser` and across `closeConnection()` and
 * `openConnection()`.
 *
 * The socket itself is a `CoordinatorSocket` from `@stream-io/ws`, built anew by every
 * {@link connect}. It dials, authenticates, pings, watches for silence, dials again with a backoff
 * and refreshes a refused token. This class wires it to the client: events go to
 * `client.dispatchEvent`, the status to {@link state}, the connection ID to
 * `client.connectionIdManager`. It assumes state can be recovered by querying the channels again.
 *
 * It also owns the long-poll ({@link fallback}), which `state` describes after an
 * `enableWSFallback` switch, and its network-status subscription.
 */
export class WSConnection extends WithSubscriptions {
  state: StateStore<WSConnectionState>;
  /**
   * The socket of the current {@link connect}. Prefer {@link isHealthy} to it.
   *
   * @internal
   */
  socket?: CoordinatorSocket<StreamEvent>;
  /**
   * The long-poll, once `enableWSFallback` has switched to it. Never cleared, not even by
   * `disconnectUser()`.
   *
   * @internal
   */
  fallback?: WSConnectionFallback;
  /** @internal */
  readonly client: StreamChat;
  private readonly configController: ConfigController<WSConnectionConfig>;
  /** Out-of-range values already warned about, so a bad setting is reported once per value. */
  private warnedClamps = new Map<string, number>();
  /** Set while a socket that was up and then refused for good waits to be reopened. */
  private stopWatchingForReopen?: () => void;
  private closedOnPurpose = false;
  /** The socket whose first connection `connect()` is still waiting for. */
  private connecting?: CoordinatorSocket<StreamEvent>;
  /** Whether the current socket is up, and whether it has been at least once. */
  private socketIsUp = false;
  private socketWasUp = false;
  private releaseSocket?: () => void;

  constructor({ client }: { client: StreamChat }) {
    super();
    this.configController = new ConfigController<WSConnectionConfig>({
      defaults: DEFAULT_WS_CONNECTION_CONFIG,
      // Runs on every derivation and every patch, so a limit cannot be escaped by setting it again.
      applyAuthority: (requested) => this.applyConfigBounds(requested),
    });
    this.client = client;
    this.state = new StateStore<WSConnectionState>({
      isHealthy: false,
      lastHealthyAt: null,
      lastUnhealthyAt: null,
    });
  }

  get configState(): StateStore<WSConnectionConfig> {
    return this.configController.state;
  }

  /** Read when a socket is built: an update reaches the next `connect()`, not an open socket. */
  public get config(): Readonly<WSConnectionConfig> {
    return this.configState.getLatestValue();
  }

  /** Clamps the timing knobs into {@link WS_CONNECTION_CONFIG_BOUNDS}, warning once per value. */
  private applyConfigBounds(requested: WSConnectionConfig): WSConnectionConfig {
    const { clamped, corrections } = clampWSConnectionConfig(requested);

    for (const correction of corrections) {
      if (this.warnedClamps.get(correction.field) === correction.requested) continue;
      this.warnedClamps.set(correction.field, correction.requested);

      logger
        .withExtraTags('wsConnection')
        .warn(
          `The WebSocket setting '${correction.field}' is outside its supported range; using ${correction.used}ms instead of ${correction.requested}ms.`,
          { bounds: WS_CONNECTION_CONFIG_BOUNDS[correction.field as 'pingIntervalMs'] },
        );
    }

    return clamped;
  }

  /**
   * Merges a partial configuration into the resolved config.
   *
   * @param config - Fields to merge into the resolved config.
   */
  public updateConfig(config: Partial<WSConnectionConfig>) {
    this.configController.patch(config);
  }

  /**
   * Re-derives the configuration from the declarative slice.
   *
   * @param config - The declarative slice. Leave it out to rebuild from the defaults.
   */
  public initializeConfig(config?: Partial<WSConnectionConfig>) {
    this.configController.initialize(config);
  }

  /** Read from {@link state}, so it survives socket replacement and is `false` before connecting. */
  get isHealthy(): boolean {
    return this.state.getLatestValue().isHealthy;
  }

  /** Whether a connection attempt is in flight (the long-poll's, after a fallback switch). */
  get isConnecting(): boolean {
    if (this.fallback) return this.fallback.isConnecting;
    if (this.connecting) return true;
    const kind = this.socket?.state.getLatestValue().kind;
    return kind === 'connecting' || kind === 'authenticating';
  }

  /**
   * Whether the last thing asked of the connection was a deliberate close (`closeConnection()`,
   * `disconnectUser()`): nothing is open and nothing is being opened. `false` on a new client.
   */
  get isDisconnected(): boolean {
    return this.closedOnPurpose;
  }

  /**
   * Records this connection's status and returns whether it changed. Called on every status
   * transition of the socket, and by {@link fallback} once it takes over.
   *
   * @internal
   */
  _setStatus({ isHealthy }: { isHealthy: boolean }): boolean {
    if (this.isHealthy === isHealthy) return false;
    if (isHealthy) this.stopReopenWatch();

    const now = new Date();
    this.state.partialNext(
      isHealthy ? { isHealthy, lastHealthyAt: now } : { isHealthy, lastUnhealthyAt: now },
    );

    return true;
  }

  /**
   * Routes the device's network status to {@link fallback} once set, and reopens a refused socket
   * when the network returns.
   */
  public registerSubscriptions = (): Unsubscribe => {
    if (!this.hasSubscriptions) {
      this.addUnsubscribeFunction(
        // Also what keeps the monitor listening for as long as the client lives.
        this.client.networkConnection.subscribe((isOnline) => {
          // `undefined` is unknown, not offline: acting on it would tear down a healthy
          // connection on hosts with no reporter.
          if (typeof isOnline !== 'boolean') return;
          this.fallback?._applyNetworkStatus(isOnline);
          if (isOnline && this.stopWatchingForReopen) this.reopen();
        }),
      );
    }

    this.incrementRefCount();
    return () => this.unregisterSubscriptions();
  };

  /**
   * Builds a fresh socket and opens it, closing any previous one. The socket then stays connected
   * until {@link disconnect}. With `enableWSFallback`, a network failure switches to the long-poll
   * ({@link fallback}), which every later call connects instead.
   *
   * @param timeout - Connect timeout for a new socket, in milliseconds; the long-poll ignores it.
   *   Defaults to `config.connectTimeoutMs`. After a timeout the socket keeps trying.
   * @returns The server's `connection.ok` event, or `undefined` when the long-poll is already
   *   connecting or connected.
   */
  async connect(timeout: number = this.config.connectTimeoutMs): ConnectAPIResponse {
    // Once switched, stay on the long-poll.
    if (this.fallback) {
      this.closedOnPurpose = false;
      return await this.fallback.connect();
    }

    // The socket being replaced would keep reconnecting alongside the new one. Safe:
    // `openConnection()` returns early while a healthy connection exists or an attempt is in flight.
    // Closed with a normal close frame; nothing waits for the answer.
    void this.socket?.disconnect().catch(() => undefined);
    this.dropSocket();
    const socket = this.buildSocket();
    // Only now: a socket that could not be built leaves a closed connection closed.
    this.closedOnPurpose = false;
    // Arm before anything can await a connection ID. A no-op while one is still held.
    this.client.connectionIdManager.arm();
    this.connecting = socket;

    try {
      const hello = await socket.connect(timeout);
      socketLogger.withExtraTags('connect').info('Established a WebSocket connection.');
      return hello as unknown as ConnectionOpen;
    } catch (cause) {
      socketLogger
        .withExtraTags('connect')
        .warn('An error occurred while connecting.', { error: cause });

      if (cause instanceof CoordinatorSocketError && cause.kind === 'aborted') {
        // Closed while connecting, as an app going to the background does. This attempt never
        // settles: the client's connect promise stays pending for the socket that reopens it, and
        // `disconnectUser()` rejects it.
        return await new Promise<never>(() => undefined);
      }

      const error = toWSConnectError(cause);
      // Replaced or closed since: this attempt has no say over the connection any more.
      if (this.socket !== socket || this.closedOnPurpose) throw error;

      // Fall back only on a WS/network error, and not when the device is offline.
      if (
        this.config.enableWSFallback &&
        isWSFailure(error as APIError) &&
        !this.client.networkConnection.isOffline
      ) {
        logger.withExtraTags('connect').info('WS failed, fallback to longpoll');
        this.client.dispatchEvent({
          type: 'connection.fallback_activated',
          mode: 'longpoll',
        });

        void this.closeSocket(); // close WS so no retry
        this.fallback = new WSConnectionFallback({ client: this.client });
        return await this.fallback.connect();
      }

      // A failure that is not the network's (a refused client, an unusable token) is not retried:
      // the socket stops, and the pending connection ID is settled.
      if (!isWSFailure(error as APIError)) {
        void this.closeSocket();
        this.client.connectionIdManager.rejectConnectionId(error);
      }
      throw error;
    } finally {
      if (this.connecting === socket) this.connecting = undefined;
    }
  }

  private buildSocket(): CoordinatorSocket<StreamEvent> {
    const { client, config } = this;

    if (!client.wsBaseURL) {
      throw Error('Property wsBaseURL is not set');
    }

    const { products } = client._buildWSAuthPayload();
    const socket = new CoordinatorSocket<StreamEvent>({
      apiKey: client.key,
      authType: client.getAuthType(),
      baseUrl: client.wsBaseURL,
      clientId: client.clientId,
      logger: socketLogger,
      network: client.networkConnection,
      // An accelerator, never a precondition: only an "offline" that a live connection bore out
      // holds the redial, so a wrong report cannot keep the client from connecting.
      offline: 'hint',
      products,
      timing: {
        connectTimeoutMs: config.connectTimeoutMs,
        healthCheckGraceMs: config.healthCheckGracePeriodMs,
        pingIntervalMs: config.pingIntervalMs,
      },
      // The client's own token manager, shared with its requests: one token between them.
      tokens: client.anonymous ? undefined : client.tokenManager,
      urlParams: config.urlParams,
      // Read at every dial: the client keeps its own user current (`user.updated`), and a redial
      // with the details of the first connect would write the old ones back.
      // An augmented `CustomUserData` has no index signature, which the socket's `custom` asks for.
      user: () => client._buildWSAuthPayload().user_details as SocketUser,
      userAgent: client.getUserAgent(),
    });

    const stopEvents = socket.on('*', (event) => {
      if (this.socket === socket) client.dispatchEvent(event);
    });
    // The state is told before the event that caused it is dispatched: "the socket is up" implies
    // "there is an ID to watch on" by the time a `connection.ok` listener runs.
    const stopState = socket.state.subscribe((state) => {
      if (this.socket === socket) this._applySocketState(state);
    });

    this.socket = socket;
    // The socket dropped before this one reported its own end. This one starts down regardless.
    this.socketIsUp = false;
    this.socketWasUp = false;
    this.releaseSocket = () => {
      // Disposed while still subscribed, so a socket dropped while up is recorded as down.
      socket.dispose();
      stopEvents();
      stopState();
    };

    return socket;
  }

  private dropSocket() {
    this.releaseSocket?.();
    this.socket = undefined;
    this.releaseSocket = undefined;
  }

  /** Closes the socket without attempting to recover. */
  private closeSocket(timeout?: number): Promise<void> {
    // Now, not when the rejected `connect()` resumes: an `openConnection()` in the same tick must
    // not take this attempt for one in flight.
    this.connecting = undefined;
    // A deliberate close still expects a reopen (mobile backgrounding), so waiters keep waiting:
    // invalidating drops the dead ID and arms a fresh deferred for the next socket.
    this.client.connectionIdManager.invalidate();
    const { socket } = this;
    // The socket's `closed` state drops the status synchronously.
    const closed = socket?.disconnect(timeout) ?? Promise.resolve();

    return closed.finally(() => {
      if (socket && this.socket === socket) this.dropSocket();
    });
  }

  /**
   * Publishes the socket's state: the connection ID first, then the status.
   *
   * @internal
   */
  _applySocketState(state: CoordinatorSocketState) {
    const { client } = this;

    if (state.kind === 'connected') {
      if (this.socketIsUp) return;
      this.socketIsUp = true;
      this.socketWasUp = true;
      client.connectionIdManager.resolveConnectionId(state.connectionId);
      this._setStatus({ isHealthy: true });
      // A connection `connect()` is not waiting for came from a redial: the promises held by the
      // client describe an attempt that is over.
      if (!this.connecting) client._settleConnectPromises();
      return;
    }

    if (this.socketIsUp) {
      this.socketIsUp = false;
      // The ID is dead; invalidating arms a fresh deferred so requests wait for the reconnect.
      client.connectionIdManager.invalidate();
      this._setStatus({ isHealthy: false });
      // The server keys channel watches by connection ID, so they are gone the moment the socket
      // is. A deliberate close marks them itself.
      if (!(state.kind === 'closed' && state.reason === 'user')) {
        client.channelManager.markChannelsWatchInterrupted();
      }
    }

    if (state.kind === 'closed' && state.reason === 'refused') {
      socketLogger
        .withExtraTags('connection')
        .warn('The WebSocket connection was refused and will not be retried.', {
          error: state.cause,
        });
      // Giving up: reject the deferred armed when the socket went down, or waiting requests hang.
      client.connectionIdManager.rejectConnectionId(
        toWSConnectError(
          state.cause ?? new Error('The WebSocket connection was refused'),
        ),
      );
      // A connection that was up is worth another try once something changes: a token provider
      // that kept handing out an expired token may have recovered.
      if (this.socketWasUp) this._watchForReopen();
    }
  }

  /**
   * Closes the socket and, after an `enableWSFallback` switch, the long-poll too, telling the server
   * to close its connection ID.
   *
   * @param timeout - Bounds the socket's close frame and the long-poll's close request, in
   *   milliseconds. Defaults to 1s and 2s respectively.
   */
  async disconnect(timeout?: number): Promise<void> {
    socketLogger.withExtraTags('disconnect').info('Closing the WebSocket connection.');
    // Read before the socket is closed: the long-poll's close request must carry it.
    const connectionId = this.client.connectionIdManager.connectionId;
    this.stopReopenWatch();
    this.closedOnPurpose = true;
    await Promise.all([
      this.closeSocket(timeout),
      this.fallback?.disconnect(timeout, connectionId),
    ]);
  }

  /**
   * Opens a new connection the next time the network or the app comes back, for a socket that was
   * up and then refused for good. Ends with the next healthy connection or `disconnect()`.
   *
   * @internal
   */
  _watchForReopen(): void {
    // The network's return is heard by the subscription of `registerSubscriptions`.
    this.stopWatchingForReopen ??= this.client.networkConnection.onForeground(() =>
      this.reopen(),
    );
  }

  private stopReopenWatch(): void {
    this.stopWatchingForReopen?.();
    this.stopWatchingForReopen = undefined;
  }

  private reopen(): void {
    const { client } = this;
    if (this.fallback || !client.userId || this.isHealthy || this.isConnecting) return;

    logger
      .withExtraTags('wsConnection')
      .info('Reopening the WebSocket connection that was refused.');
    // A failed attempt leaves the watch in place for the next change.
    Promise.resolve(client.openConnection()).catch(() => undefined);
  }
}
