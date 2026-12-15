import type { CoordinatorSocketState } from '@stream-io/ws/coordinator';
import type { StableWSConnection } from '../../../src/connection';

/** The states a `CoordinatorSocket` reports, for tests that tell a `StableWSConnection` of one. */
export const socketState = {
  closedByUser: (): CoordinatorSocketState => ({
    cause: undefined,
    kind: 'closed',
    reason: 'user',
  }),
  connected: (connectionId = 'mock-connection-id'): CoordinatorSocketState => ({
    connectionId,
    hello: { connection_id: connectionId, type: 'connection.ok' },
    kind: 'connected',
    resumed: false,
  }),
  reconnecting: (): CoordinatorSocketState => ({
    attempt: 1,
    cause: undefined,
    kind: 'reconnecting',
    retryAt: Date.now(),
  }),
};

/** Tells `connection` its socket connected, as the `connection.ok` of a dial does. */
export const markSocketUp = (connection: StableWSConnection, connectionId?: string) =>
  connection._applySocketState(socketState.connected(connectionId));

/** Tells `connection` its socket dropped and is waiting to dial again. */
export const markSocketDown = (connection: StableWSConnection) =>
  connection._applySocketState(socketState.reconnecting());
