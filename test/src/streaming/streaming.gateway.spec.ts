import type { Readable } from 'node:stream';
import { StreamingGateway } from '../../../src/streaming/streaming.gateway.ts';
import { WsAuthError } from '../../../src/streaming/ws-hmac-auth.service.ts';
import { AiUnavailableError } from '../../../src/ai/ai-availability.ts';
import { FakeWsClient } from '../../support/fake-ws-client.ts';

const settle = () => new Promise((r) => setTimeout(r, 10));

/** Reads the audio the gateway forwards, then yields the scripted deltas (or throws). */
function transcriber(deltas: string[], fail?: Error) {
  const heard: string[] = [];
  return {
    heard,
    async *run(audio: Readable): AsyncIterable<string> {
      for await (const chunk of audio) heard.push(String(chunk));
      for (const d of deltas) yield d;
      if (fail) throw fail;
    },
  };
}

function setup(opts: { deltas?: string[]; fail?: Error; blocked?: boolean; auth?: () => string } = {}) {
  const t = transcriber(opts.deltas ?? ['Hello ', 'world'], opts.fail);
  const streaming = { transcribeStream: jest.fn((audio: Readable) => t.run(audio)) };
  const utterances = {
    transcribeUtterances: jest.fn(async function* (audio: Readable) {
      for await (const d of t.run(audio)) yield { type: 'final', utteranceId: d, text: d };
    }),
  };
  const users = { resolve: jest.fn().mockResolvedValue({ id: 'u1', blocked: opts.blocked ?? false }), paymentUrl: 'https://pay' };
  const liveTracks = {
    start: jest.fn().mockResolvedValue('track-1'),
    savePartial: jest.fn().mockResolvedValue(undefined),
    finalize: jest.fn().mockResolvedValue(undefined),
    markFailed: jest.fn().mockResolvedValue(undefined),
  };
  const wsAuth = { validate: jest.fn(opts.auth ?? (() => 'DEVICE-1234')) };
  const gateway = new StreamingGateway(streaming as never, utterances as never, users as never, liveTracks as never, wsAuth as never);
  const client = new FakeWsClient();
  const connect = (query = '') => gateway.handleConnection(client as never, { url: `/audio/live?${query}`, headers: { host: 'x' } } as never);
  return { gateway, client, connect, streaming, utterances, users, liveTracks, heard: t.heard };
}

describe('StreamingGateway', () => {
  it('streams transcript deltas, saves the track and closes with done', async () => {
    const { client, connect, liveTracks, heard } = setup();
    connect('channel=wear-live');
    client.audio('a1');
    client.audio('a2');
    await settle();
    client.text('end');
    await settle();

    expect(heard.join('')).toBe('a1a2');
    expect(liveTracks.start).toHaveBeenCalledWith('u1', 'wear-live');
    expect(client.sent).toEqual([
      { type: 'transcript', text: 'Hello ' },
      { type: 'transcript', text: 'world' },
      { type: 'done', fullText: 'Hello world', trackId: 'track-1' },
    ]);
    expect(liveTracks.finalize).toHaveBeenCalledWith('track-1', 'u1', 'Hello world');
    expect(client.closedWith).not.toBeNull();
  });

  it('uses utterance transcription with vad=1 and saves after each utterance', async () => {
    const { client, connect, utterances, streaming, liveTracks } = setup({ deltas: ['One.', 'Two.'] });
    connect('vad=1&lang=uk');
    client.audio('a');
    await settle();
    client.text('end');
    await settle();

    expect(utterances.transcribeUtterances).toHaveBeenCalledWith(expect.anything(), { language: 'uk' });
    expect(streaming.transcribeStream).not.toHaveBeenCalled();
    expect(liveTracks.savePartial).toHaveBeenCalledTimes(2);
  });

  it('rejects a connection that fails HMAC auth with 1008', () => {
    const { client, connect, users } = setup({ auth: () => { throw new WsAuthError('Signature expired'); } });

    connect();

    expect(client.closedWith).toEqual([1008, 'Signature expired']);
    expect(users.resolve).not.toHaveBeenCalled();
  });

  it('refuses a user over the free quota with the payment URL and drops the audio', async () => {
    const { client, connect, liveTracks } = setup({ blocked: true });
    connect();
    client.audio('a');
    await settle();
    client.audio('b');

    expect(client.sent).toEqual([{ type: 'error', message: 'Free quota exceeded. Please upgrade to continue.', paymentUrl: 'https://pay' }]);
    expect(liveTracks.start).not.toHaveBeenCalled();
  });

  it('marks the track failed and tells the device when AI is unavailable', async () => {
    const { client, connect, liveTracks } = setup({ deltas: ['partial '], fail: new AiUnavailableError('quota') });
    connect();
    client.audio('a');
    await settle();
    client.text('end');
    await settle();

    expect(liveTracks.markFailed).toHaveBeenCalledWith('track-1', 'partial ');
    expect(client.sent.at(-1)).toEqual({ type: 'error', message: 'quota', code: 'ai_unavailable' });
  });

  it('finishes and saves the session when the device disconnects without "end"', async () => {
    const { gateway, client, connect, liveTracks } = setup();
    connect();
    client.audio('a');
    await settle();
    gateway.handleDisconnect(client as never);
    await settle();

    expect(liveTracks.finalize).toHaveBeenCalledWith('track-1', 'u1', 'Hello world');
  });
});
