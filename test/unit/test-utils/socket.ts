import { vi } from 'vitest';
import { WSConnection } from '../../../src/connection';
import type {
  CoordinatorSocket,
  CoordinatorSocketState,
} from '@stream-io/ws/coordinator';

/** The states a `CoordinatorSocket` reports, for tests that tell a `WSConnection` of one. */
export const socketState = {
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
export const markSocketUp = (connection: WSConnection, connectionId?: string) =>
  connection._applySocketState(socketState.connected(connectionId));

/** Tells `connection` its socket dropped and is waiting to dial again. */
export const markSocketDown = (connection: WSConnection) =>
  connection._applySocketState(socketState.reconnecting());

type BuildsSocket = { buildSocket(): CoordinatorSocket };

/**
 * Replaces `connect` on every socket a `WSConnection` builds from here on, so nothing is dialled.
 * The seam is the socket, not `WSConnection.connect`, so the wiring around it still runs.
 *
 * @returns The mock that stands in for `connect`.
 */
export const stubSocketConnect = (connect: (timeout?: number) => Promise<unknown>) => {
  const stub = vi.fn(connect);
  const prototype = WSConnection.prototype as unknown as BuildsSocket;
  const build = prototype.buildSocket;
  vi.spyOn(prototype, 'buildSocket').mockImplementation(function (this: BuildsSocket) {
    const socket = build.call(this);
    socket.connect = stub as never;
    return socket;
  });
  return stub;
};
