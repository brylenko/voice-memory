import { EventEmitter } from 'node:events';

/** Stands in for the `ws` client: the test plays the server side. */
export class FakeWebSocket extends EventEmitter {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  readonly sent: Array<Record<string, unknown>> = [];

  constructor(readonly url: string, readonly options: { headers?: Record<string, string> }) {
    super();
    FakeWebSocket.instances.push(this);
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }

  close(): void {
    if (this.readyState === FakeWebSocket.CLOSED) return;
    this.readyState = FakeWebSocket.CLOSED;
    this.emit('close', 1000, Buffer.alloc(0));
  }

  /** Server accepts the connection. */
  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.emit('open');
  }

  /** Server sends an event. */
  serverSends(event: Record<string, unknown>): void {
    this.emit('message', Buffer.from(JSON.stringify(event)));
  }

  sentTypes(): unknown[] {
    return this.sent.map((e) => e.type);
  }
}
