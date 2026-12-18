// Imported, not the global from jest.setup.js: @types/jest lacks unstable_mockModule.
import { jest } from '@jest/globals';
import { PassThrough } from 'node:stream';
import { FakeWebSocket } from '../../../support/fake-websocket.ts';

jest.unstable_mockModule('ws', () => ({ default: FakeWebSocket }));
const { OpenAiStreamingTranscriptionAdapter } = await import('../../../../src/ai/adapters/openai-streaming-transcription.adapter.ts');

const tick = () => new Promise((r) => setImmediate(r));

function start(language?: string) {
  const audio = new PassThrough();
  const adapter = new OpenAiStreamingTranscriptionAdapter({ get: () => 'sk-test' } as never);
  const it = adapter.transcribeStream(audio, { language })[Symbol.asyncIterator]();
  const collected = (async () => { const out: string[] = []; for (let r = await it.next(); !r.done; r = await it.next()) out.push(r.value); return out; })();
  return { audio, collected, ws: () => FakeWebSocket.instances.at(-1)! };
}

describe('OpenAiStreamingTranscriptionAdapter', () => {
  beforeEach(() => { FakeWebSocket.instances = []; });

  it('buffers audio until the session is ready, then streams deltas until the turn completes', async () => {
    const { audio, collected, ws } = start('uk');
    await tick();
    audio.write(Buffer.from('early'));
    ws().open();

    expect(ws().options.headers?.Authorization).toBe('Bearer sk-test');
    expect(ws().sent[0]).toMatchObject({ type: 'session.update' });
    expect(JSON.stringify(ws().sent[0])).toContain('"language":"uk"');

    ws().serverSends({ type: 'session.created' });
    audio.write(Buffer.from('late'));
    audio.end();
    await tick();
    expect(ws().sentTypes()).toEqual(['session.update', 'input_audio_buffer.append', 'input_audio_buffer.append', 'input_audio_buffer.commit']);
    expect(ws().sent[1].audio).toBe(Buffer.from('early').toString('base64'));

    ws().serverSends({ type: 'conversation.item.input_audio_transcription.delta', delta: 'Hel' });
    ws().serverSends({ type: 'conversation.item.input_audio_transcription.delta', delta: 'lo' });
    ws().serverSends({ type: 'conversation.item.input_audio_transcription.completed' });

    await expect(collected).resolves.toEqual(['Hel', 'lo']);
  });

  it('commits audio that ended before the session was ready', async () => {
    const { audio, ws } = start();
    await tick();
    audio.end(Buffer.from('all'));
    await tick();
    ws().open();
    ws().serverSends({ type: 'session.created' });

    expect(ws().sentTypes()).toEqual(['session.update', 'input_audio_buffer.append', 'input_audio_buffer.commit']);
    ws().close();
  });

  it('ignores an empty-commit error but fails on others', async () => {
    const { collected, ws } = start();
    await tick();
    ws().open();
    ws().serverSends({ type: 'error', error: { code: 'input_audio_buffer_commit_empty' } });
    ws().serverSends({ type: 'error', error: { code: 'server_error', message: 'boom' } });

    await expect(collected).rejects.toThrow('boom');
  });
});
