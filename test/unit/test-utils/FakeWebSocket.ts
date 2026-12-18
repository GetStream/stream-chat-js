import { vi } from 'vitest';

type Handler = ((event: any) => void) | null;

const b64url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** A JWT-shaped token for `userId`, with a signature nobody checks. */
export const tokenFor = (userId: string, claims: Record<string, unknown> = {}) =>
  `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ user_id: userId, ...claims })}.signature`;

/**
 * A `WebSocket` for tests, installed as the global one with {@link FakeWebSocket.install}. By
 * default it behaves as the coordinator does for a good client: it opens, answers the auth frame
 * with `connection.ok` and each health check with one of its own.
 */
export class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  /** Every socket constructed since `install()`, in order. */
  static instances: FakeWebSocket[] = [];
  /**
   * What a new socket does by itself: `accept` opens and answers the auth frame, `open` only
   * opens, `hold` stays connecting, `refuse` closes without opening.
   */
  static behavior: 'accept' | 'open' | 'hold' | 'refuse' = 'accept';
  /** Whether a health check is answered. */
  static answersPings = true;
  static sendThrows = false;

  static install(behavior: (typeof FakeWebSocket)['behavior'] = 'accept') {
    FakeWebSocket.instances = [];
    FakeWebSocket.behavior = behavior;
    FakeWebSocket.answersPings = true;
    FakeWebSocket.sendThrows = false;
    vi.stubGlobal('WebSocket', FakeWebSocket);
  }

  static get last(): FakeWebSocket {
    const last = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
    if (!last) throw new Error('No WebSocket was opened');
    return last;
  }

  CONNECTING = 0;
  OPEN = 1;
  CLOSING = 2;
  CLOSED = 3;

  onopen: Handler = null;
  onclose: Handler = null;
  onerror: Handler = null;
  onmessage: Handler = null;

  readyState = FakeWebSocket.CONNECTING;
  /** The frames the client sent, as they were sent. The first one is the auth frame. */
  sent: string[] = [];
  /** What the client closed the socket with, once it did. */
  closedWith?: { code?: number; reason?: string };
  connectionId: string;

  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
    this.connectionId = `conn-${FakeWebSocket.instances.length}`;
    const { behavior } = FakeWebSocket;
    if (behavior === 'hold') return;
    queueMicrotask(() => {
      if (behavior === 'refuse') this.drop(1006);
      else this.open();
    });
  }

  /** The frames the client sent, parsed. */
  get frames(): any[] {
    return this.sent.map((frame) => JSON.parse(frame));
  }

  get authFrame(): any {
    return this.frames[0];
  }

  send(data: string) {
    if (FakeWebSocket.sendThrows) throw new Error('send failed');
    this.sent.push(data);
    // Answered in a later microtask: a real socket never delivers a frame from within `send()`.
    if (this.sent.length === 1) {
      if (FakeWebSocket.behavior === 'accept') queueMicrotask(() => this.hello());
      return;
    }
    if (FakeWebSocket.answersPings && data.includes('health.check')) {
      queueMicrotask(() =>
        this.receive({ connection_id: this.connectionId, type: 'health.check' }),
      );
    }
  }

  close(code?: number, reason?: string) {
    if (this.readyState === FakeWebSocket.CLOSED) return;
    this.readyState = FakeWebSocket.CLOSED;
    this.closedWith = { code, reason };
    this.onclose?.({ code: code ?? 1000, reason: reason ?? '', wasClean: true });
  }

  /** Opens the socket, as the network does. */
  open() {
    if (this.readyState !== FakeWebSocket.CONNECTING) return;
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.({ type: 'open' });
  }

  /** The coordinator accepts the client. */
  hello(connectionId = this.connectionId, extra: Record<string, unknown> = {}) {
    this.connectionId = connectionId;
    this.receive({
      connection_id: connectionId,
      created_at: 1628678564222203145,
      me: { created_at: 1627391903293696000, id: 'amin', role: 'user' },
      type: 'connection.ok',
      ...extra,
    });
  }

  /** The coordinator refuses the client, or ends a live connection, with an error frame. */
  refuse(code: number, statusCode = 401, message = 'refused') {
    this.receive({
      error: { code, message, StatusCode: statusCode },
      type: 'connection.error',
    });
  }

  /** A frame arrives. */
  receive(event: object | string) {
    if (this.readyState !== FakeWebSocket.OPEN) return;
    this.onmessage?.({ data: typeof event === 'string' ? event : JSON.stringify(event) });
  }

  /** The connection is lost: the socket closes without the client having asked. */
  drop(code = 1006, reason = '') {
    if (this.readyState === FakeWebSocket.CLOSED) return;
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason, wasClean: false });
  }
}
