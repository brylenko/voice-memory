import { EventEmitter } from 'node:events';

/** A gateway-side `ws` client: records what the server sends and how it closes. */
export class FakeWsClient extends EventEmitter {
  readyState = 1; // WebSocket.OPEN
  readonly sent: Array<Record<string, unknown>> = [];
  readonly binary: Buffer[] = [];
  closedWith: [number?, string?] | null = null;

  send(data: string | Buffer): void {
    if (Buffer.isBuffer(data)) this.binary.push(data);
    else this.sent.push(JSON.parse(data));
  }

  close(code?: number, reason?: string): void {
    this.closedWith = [code, reason];
    this.readyState = 3;
  }

  /** The device sends an audio frame. */
  audio(bytes: string): void {
    this.emit('message', Buffer.from(bytes), true);
  }

  /** The device sends a text frame. */
  text(value: string): void {
    this.emit('message', Buffer.from(value), false);
  }
}
