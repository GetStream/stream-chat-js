import {
  CoordinatorSocket,
  CoordinatorSocketError,
  TokenManager as SocketTokenManager,
} from '@stream-io/ws/coordinator';
import { chatLoggerSystem } from '../../logger';
import { sleep } from '../../utils';
import type {
  CoordinatorSocketConfig,
  CoordinatorSocketState,
} from '@stream-io/ws/coordinator';
import type { ConnectionOpen, Event as StreamEvent } from '../../types';
import type { WSConnection } from './WSConnection';
import type { StreamChat } from '../../client';
import type { TokenManager } from '../../token_manager';
import type { WSConnectionConfig } from './types';

const logger = chatLoggerSystem.getLogger('connection');

/** The message `connect()` has always rejected with when the socket did not connect in time. */
const CONNECT_TIMEOUT_MESSAGE = 'initial WS connection could not be established';

/**
 * The error a failed `connect()` rejects with: a JSON summary in the message (`code`, `StatusCode`,
 * `message`, `isWSFailure`), as this SDK has always reported it and `isWSFailure()` reads it, with
 * the socket's own error as the `cause`.
 *
 * `isWSFailure` is `false` when the server refused the client or the token is unusable: the socket
 * has given up, or will only be refused again.
 */
export const toWSConnectError = (error: unknown): Error => {
  if (!(error instanceof CoordinatorSocketError)) {
    return error instanceof Error ? error : new Error(String(error));
  }

  if (error.kind === 'token-provider') {
    // `TokenManager.loadToken` already words a failing provider.
    return error.cause instanceof Error
      ? error.cause
      : new Error(`Call to tokenProvider failed with message: ${error.message}`, {
          cause: error,
        });
  }

  if (error.kind === 'token-mismatch') {
    return new Error(
      'userToken does not have a user_id or is not matching with user.id',
      { cause: error },
    );
  }

  const timedOut = error.kind === 'handshake-timeout';
  // A connect that timed out carries what the last dial failed with.
  const reason =
    timedOut && error.cause instanceof CoordinatorSocketError ? error.cause : error;
  const refused = reason.kind === 'refused';

  return new Error(
    JSON.stringify({
      code: refused ? reason.code : timedOut ? '' : (reason.closeCode ?? ''),
      StatusCode: refused ? reason.statusCode : '',
      message: timedOut && !refused ? CONNECT_TIMEOUT_MESSAGE : reason.message,
      isWSFailure: !refused,
    }),
    { cause: error },
  );
};

/**
 * The token source the socket reads, backed by the client's `TokenManager`, so the socket and the
 * HTTP requests hold one token: a refresh by either is seen by the other.
 */
const createSocketTokenManager = (tokenManager: TokenManager) => {
  let lastToken: string | undefined;

  return new SocketTokenManager(
    async () => {
      // A load in flight (the first one, or a request's refresh) is waited for, not repeated.
      await tokenManager.tokenReady()?.catch(() => undefined);

      // Somebody else has loaded another token since the socket last asked.
      if (tokenManager.token && tokenManager.token !== lastToken) {
        lastToken = tokenManager.token;
        return lastToken;
      }

      lastToken = await tokenManager.loadToken();
      return lastToken;
    },
    { refreshable: !tokenManager.isStatic() },
  );
};

/**
 * This client's WebSocket for one `connect()`: a `CoordinatorSocket` from `@stream-io/ws`, which
 * dials, authenticates, pings, watches for silence, dials again with a backoff, refreshes a refused
 * token and holds while the device is offline. This class wires it to the client: events go to
 * `client.dispatchEvent`, the status to `client.wsConnection.state`, the connection ID to
 * `client.connectionIdManager`.
 *
 * It assumes state can be recovered by querying the channel again.
 */
export class StableWSConnection {
  /** The owning `WSConnection`, through which the client is reached. */
  wsConnection: WSConnection;
  /**
   * The socket of the current `connect()`.
   *
   * @internal
   */
  socket?: CoordinatorSocket<StreamEvent>;
  /** Set by `disconnect()`. */
  isDisconnected: boolean;
  isHealthy: boolean;
  /** Whether `connect()` is still waiting for its first connection. */
  private isAwaitingConnect = false;
  /** Whether this socket has been connected at least once. */
  private wasConnected = false;
  private releaseSocket?: () => void;

  constructor({ wsConnection }: { wsConnection: WSConnection }) {
    this.wsConnection = wsConnection;
    this.isDisconnected = false;
    this.isHealthy = false;
  }

  private get config(): WSConnectionConfig {
    return this.wsConnection.config;
  }

  get client(): StreamChat {
    return this.wsConnection.client;
  }

  /** Whether a connection attempt is in flight: `connect()` is pending, or the socket is dialling. */
  get isConnecting(): boolean {
    if (this.isAwaitingConnect) return true;
    const kind = this.socket?.state.getLatestValue().kind;
    return kind === 'connecting' || kind === 'authenticating';
  }

  /** Re-parents a socket supplied through `config.connection`. */
  setWSConnection(wsConnection: WSConnection) {
    this.wsConnection = wsConnection;
  }

  /**
   * Opens a new socket and keeps it connected until `disconnect()`.
   *
   * @param timeout - Connect timeout in milliseconds. Defaults to `config.connectTimeoutMs`.
   * @returns A promise that resolves once the server's `connection.ok` hello event arrives. After a
   *   timeout the socket keeps trying.
   */
  async connect(timeout: number = this.config.connectTimeoutMs) {
    if (this.isAwaitingConnect) {
      throw Error(
        `You've called connect twice, can only attempt 1 connection at the time`,
      );
    }

    this.dropSocket();
    this.isDisconnected = false;
    const socket = this.buildSocket();
    // Arm before anything can await a connection ID. A no-op while one is still held.
    this.client.connectionIdManager.arm();
    this.isAwaitingConnect = true;

    const startedAt = Date.now();
    try {
      const hello = await socket.connect(timeout);
      logger.withExtraTags('connect').info('Established a WebSocket connection.');
      return hello as unknown as ConnectionOpen;
    } catch (error) {
      this.isAwaitingConnect = false;
      logger
        .withExtraTags('connect')
        .warn('An error occurred while connecting.', { error });

      if (error instanceof CoordinatorSocketError && error.kind === 'aborted') {
        // Closed while connecting, as an app going to the background does. Whoever awaits the
        // connect is given the rest of the timeout, in which a reopened socket can answer instead.
        await sleep(Math.max(0, timeout - (Date.now() - startedAt)));
        throw toWSConnectError(
          new CoordinatorSocketError('handshake-timeout', CONNECT_TIMEOUT_MESSAGE, {
            cause: error,
          }),
        );
      }

      throw toWSConnectError(error);
    } finally {
      this.isAwaitingConnect = false;
    }
  }

  /**
   * Closes the socket without attempting to recover.
   *
   * @param timeout - How long to wait for the server's close frame, in milliseconds. Defaults to 1s.
   */
  disconnect(timeout?: number): Promise<void> {
    logger.withExtraTags('disconnect').info('Closing the WebSocket connection.');

    this.isDisconnected = true;
    // Now, not when the rejected `connect()` resumes: an `openConnection()` in the same tick must
    // not take this attempt for one in flight.
    this.isAwaitingConnect = false;
    // A deliberate close still expects a reopen (mobile backgrounding), so waiters keep waiting:
    // invalidating drops the dead ID and arms a fresh deferred for the next socket.
    this.client.connectionIdManager.invalidate();
    const { socket } = this;
    // The socket's `closed` state drops the status synchronously.
    const closed = socket?.disconnect(timeout) ?? Promise.resolve();
    // For a socket that could not say so itself.
    this._applySocketState({ cause: undefined, kind: 'closed', reason: 'user' });

    return closed.finally(() => {
      if (socket && this.socket === socket) this.dropSocket();
    });
  }

  /**
   * Applies a device network status change to this socket.
   *
   * @param event - A DOM-shaped object whose `type` is `'online'` or `'offline'`. Only `type` is
   *   read.
   * @deprecated Use `client.networkConnection.setStatus(isOnline)` or
   *   `client.networkConnection.setStatusReporter(…)` instead.
   */
  onlineStatusChanged = (event: Event) => {
    this.wsConnection.onlineStatusChanged(event);
  };

  private buildSocket(): CoordinatorSocket<StreamEvent> {
    const { client, config } = this;

    if (!client.wsBaseURL) {
      throw Error('Property wsBaseURL is not set');
    }

    const { products, user_details } = client._buildWSAuthPayload();
    const socket = new CoordinatorSocket<StreamEvent>({
      apiKey: client.key,
      authType: client.getAuthType(),
      baseUrl: client.wsBaseURL,
      clientId: client.clientId,
      logger,
      network: this.wsConnection.networkMonitor,
      products: products ?? ['chat'],
      timing: {
        connectTimeoutMs: config.connectTimeoutMs,
        healthCheckGraceMs: config.healthCheckGracePeriodMs,
        pingIntervalMs: config.pingIntervalMs,
      },
      tokens: client.anonymous
        ? undefined
        : createSocketTokenManager(client.tokenManager),
      urlParams: config.urlParams,
      // An augmented `CustomUserData` has no index signature, which the socket's `custom` asks for.
      user: user_details as CoordinatorSocketConfig['user'],
      userAgent: client.getUserAgent(),
    });

    const stopEvents = socket.on('*', (event) => {
      if (this.socket === socket) this.client.dispatchEvent(event);
    });
    // The state is told before the event that caused it is dispatched: "the socket is up" implies
    // "there is an ID to watch on" by the time a `connection.ok` listener runs.
    const stopState = socket.state.subscribe((state) => {
      if (this.socket === socket) this._applySocketState(state);
    });

    this.socket = socket;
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

  /**
   * Publishes the socket's state: the connection ID first, then the status.
   *
   * @internal
   */
  _applySocketState(state: CoordinatorSocketState) {
    const { client } = this;

    if (state.kind === 'connected') {
      if (this.isHealthy) return;
      this.isHealthy = true;
      this.wasConnected = true;
      client.connectionIdManager.resolveConnectionId(state.connectionId);
      this.wsConnection._setStatus({ isHealthy: true });
      // A connection `connect()` is not waiting for came from a redial: the promises held by the
      // client describe an attempt that is over.
      if (!this.isAwaitingConnect) client._settleConnectPromises();
      return;
    }

    if (this.isHealthy) {
      this.isHealthy = false;
      // The ID is dead; invalidating arms a fresh deferred so requests wait for the reconnect.
      client.connectionIdManager.invalidate();
      this.wsConnection._setStatus({ isHealthy: false });
      // The server keys channel watches by connection ID, so they are gone the moment the socket
      // is. A deliberate close marks them itself.
      if (!(state.kind === 'closed' && state.reason === 'user')) {
        client.channelManager.markChannelsWatchInterrupted();
      }
    }

    if (state.kind === 'closed' && state.reason === 'refused') {
      logger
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
      if (this.wasConnected) this.wsConnection._watchForReopen();
    }
  }
}
