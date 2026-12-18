// Imported, not the global from jest.setup.js: @types/jest lacks unstable_mockModule.
import { jest } from '@jest/globals';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { FakeWebSocket } from '../../../support/fake-websocket.ts';
import { AiAvailabilityService, AiUnavailableError } from '../../../../src/ai/ai-availability.ts';

jest.unstable_mockModule('ws', () => ({ default: FakeWebSocket }));
const { OpenAiUtteranceTranscriptionAdapter } = await import('../../../../src/ai/adapters/openai-utterance-transcription.adapter.ts');

const tick = () => new Promise((r) => setImmediate(r));
const config = (values: Record<string, string> = {}) => ({ get: (k: string) => ({ openaiApiKey: 'sk-test', ...values })[k] });

function start(opts: { config?: Record<string, string>; promptHint?: string; silenceMs?: number } = {}) {
  const audio = new PassThrough();
  const availability = new AiAvailabilityService();
  const adapter = new OpenAiUtteranceTranscriptionAdapter(config(opts.config) as never, availability);
  const events = adapter.transcribeUtterances(audio, { language: 'ru', promptHint: opts.promptHint, silenceMs: opts.silenceMs });
  const collected = (async () => { const out: unknown[] = []; for await (const e of events) out.push(e); return out; })();
  const ws = FakeWebSocket.instances.at(-1)!;
  return { audio, availability, collected, ws };
}

describe('OpenAiUtteranceTranscriptionAdapter', () => {
  beforeEach(() => { FakeWebSocket.instances = []; });

  it('configures server VAD with the model, language, prompt and silence', () => {
    const { ws } = start({ config: { realtimeVadTranscriptionModel: 'gpt-4o-mini-transcribe', realtimeTranscriptionPrompt: 'Names:' }, promptHint: 'Kafka', silenceMs: 900 });
    ws.open();

    const input = (ws.sent[0].session as { audio: { input: Record<string, Record<string, unknown>> } }).audio.input;
    expect(input.transcription).toEqual({ model: 'gpt-4o-mini-transcribe', language: 'ru', prompt: 'Names: Kafka' });
    expect(input.turn_detection).toMatchObject({ type: 'server_vad', silence_duration_ms: 900 });
    ws.close();
  });

  it('emits growing partials and a final per utterance, then drains on end of audio', async () => {
    const { audio, collected, ws } = start();
    audio.write(Buffer.from('early'));
    await tick();
    ws.open();
    ws.serverSends({ type: 'session.created' });
    expect(ws.sentTypes()).toEqual(['session.update', 'input_audio_buffer.append']);

    ws.serverSends({ type: 'conversation.item.input_audio_transcription.delta', item_id: 'i1', delta: 'Привет' });
    ws.serverSends({ type: 'conversation.item.input_audio_transcription.delta', item_id: 'i1', delta: ', мир' });
    ws.serverSends({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'i1', transcript: ' Привет, мир. ' });
    audio.end();
    await tick();
    expect(ws.sentTypes().at(-1)).toBe('input_audio_buffer.commit');
    ws.serverSends({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'i2', transcript: '' });

    await expect(collected).resolves.toEqual([
      { type: 'partial', utteranceId: 'i1', text: 'Привет' },
      { type: 'partial', utteranceId: 'i1', text: 'Привет, мир' },
      { type: 'final', utteranceId: 'i1', text: 'Привет, мир.' },
    ]);
  });

  it('marks AI unavailable when the quota runs out mid-stream', async () => {
    const { availability, collected, ws } = start();
    ws.open();
    ws.serverSends({ type: 'error', error: { code: 'insufficient_quota', message: 'no money' } });

    await expect(collected).rejects.toBeInstanceOf(AiUnavailableError);
    expect(availability.isAvailable()).toBe(false);
  });

  it('fails with the HTTP status when the handshake is rejected', async () => {
    const { collected, ws } = start();
    const res = Object.assign(new EventEmitter(), { statusCode: 401 });
    ws.emit('unexpected-response', {}, res);
    res.emit('data', Buffer.from('{"error":"bad key"}'));
    res.emit('end');

    await expect(collected).rejects.toThrow('Realtime handshake rejected: HTTP 401');
  });

  it('treats a 429 quota handshake as AI unavailable', async () => {
    const { availability, collected, ws } = start();
    const res = Object.assign(new EventEmitter(), { statusCode: 429 });
    ws.emit('unexpected-response', {}, res);
    res.emit('data', Buffer.from('insufficient_quota'));
    res.emit('end');

    await expect(collected).rejects.toBeInstanceOf(AiUnavailableError);
    expect(availability.isAvailable()).toBe(false);
  });
});
