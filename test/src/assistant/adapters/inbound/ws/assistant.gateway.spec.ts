import type { Readable } from 'node:stream';
import { AssistantGateway } from '../../../../../../src/assistant/adapters/inbound/ws/assistant.gateway.ts';
import { WsAuthError } from '../../../../../../src/streaming/ws-hmac-auth.service.ts';
import { AiUnavailableError } from '../../../../../../src/ai/ai-availability.ts';
import { FakeWsClient } from '../../../../../support/fake-ws-client.ts';

const settle = () => new Promise((r) => setTimeout(r, 10));

type Ev = { type: 'partial' | 'final'; utteranceId: string; text: string };

function setup(opts: { events?: Ev[]; fail?: Error; blocked?: boolean; serverTts?: boolean; auth?: () => string } = {}) {
  const heard: string[] = [];
  const stt = {
    transcribeUtterances: jest.fn(async function* (audio: Readable) {
      for await (const chunk of audio) heard.push(String(chunk));
      for (const e of opts.events ?? []) yield e;
      if (opts.fail) throw opts.fail;
    }),
  };
  let emit: (e: { type: string; id?: string; text?: string }) => void = () => undefined;
  const session = {
    onUtterance: jest.fn(), askNow: jest.fn(), setTopic: jest.fn(), setMode: jest.fn(),
    idle: jest.fn().mockResolvedValue(undefined), close: jest.fn(),
  };
  const assistants = { create: jest.fn((_ctx, e) => { emit = e; return session; }) };
  const users = { resolve: jest.fn().mockResolvedValue({ id: 'u1', blocked: opts.blocked ?? false }), paymentUrl: 'https://pay' };
  const liveTracks = {
    start: jest.fn().mockResolvedValue('track-1'), savePartial: jest.fn().mockResolvedValue(undefined),
    finalize: jest.fn().mockResolvedValue(undefined), markFailed: jest.fn().mockResolvedValue(undefined),
  };
  const wsAuth = { validate: jest.fn(opts.auth ?? (() => 'DEVICE-1')) };
  const tts = { stream: jest.fn(async function* () { yield Buffer.from([1, 2]); }) };
  const config = { get: (k: string) => (k === 'assistant.serverTts' ? opts.serverTts ?? false : undefined) };
  const gateway = new AssistantGateway(
    stt as never, assistants as never, users as never, liveTracks as never, wsAuth as never, tts as never, config as never,
  );
  const client = new FakeWsClient();
  const connect = (query = '') => gateway.handleConnection(client as never, { url: `/assist/live?${query}`, headers: { host: 'x' } } as never);
  return { gateway, client, connect, stt, session, assistants, liveTracks, tts, heard, emit: (e: Parameters<typeof emit>[0]) => emit(e) };
}

describe('AssistantGateway', () => {
  it('starts a session from the URL options and says ready', async () => {
    const { client, connect, assistants } = setup();

    connect('mode=manual&topic=interview_it&tz=120');
    await settle();

    expect(assistants.create.mock.calls[0][0]).toEqual({ userId: 'u1', mode: 'manual', topic: 'interview_it', tzOffsetMinutes: 120 });
    expect(client.sent[0]).toEqual({ type: 'ready', mode: 'manual', serverTts: false });
  });

  it('ignores an out-of-range timezone', async () => {
    const { connect, assistants } = setup();

    connect('tz=5000');
    await settle();

    expect(assistants.create.mock.calls[0][0]).toMatchObject({ mode: 'auto', topic: 'none', tzOffsetMinutes: 0 });
  });

  it('forwards audio sent before authorization, relays utterances and saves the session when asked', async () => {
    const { client, connect, session, liveTracks, heard } = setup({
      events: [
        { type: 'partial', utteranceId: 'i1', text: 'Wha' },
        { type: 'final', utteranceId: 'i1', text: 'What is Kafka?' },
      ],
    });
    connect('save=1&lang=ru');
    client.audio('early');
    await settle();
    client.audio('late');
    client.text('end');
    await settle();

    expect(heard.join('')).toBe('earlylate');
    expect(session.onUtterance).toHaveBeenCalledWith('i1', 'What is Kafka?');
    expect(client.sent.slice(1)).toEqual([
      { type: 'partial', id: 'i1', text: 'Wha' },
      { type: 'utterance', id: 'i1', text: 'What is Kafka?' },
      { type: 'done', trackId: 'track-1' },
    ]);
    expect(liveTracks.start).toHaveBeenCalledWith('u1', 'wear-assist');
    expect(liveTracks.finalize).toHaveBeenCalledWith('track-1', 'u1', 'What is Kafka?');
    expect(session.close).toHaveBeenCalled();
  });

  it('does not save a session without save=1', async () => {
    const { client, connect, liveTracks } = setup();
    connect();
    await settle();
    client.text('end');
    await settle();

    expect(liveTracks.start).not.toHaveBeenCalled();
    expect(client.sent.at(-1)).toEqual({ type: 'done' });
  });

  it('passes control messages to the session', async () => {
    const { client, connect, session } = setup();
    connect();
    await settle();

    client.text('{"type":"ask"}');
    client.text('{"type":"topic","id":"medicine"}');
    client.text('{"type":"mode","mode":"manual"}');
    client.text('{"type":"mode","mode":"loud"}');
    client.text('not json');

    expect(session.askNow).toHaveBeenCalledTimes(1);
    expect(session.setTopic).toHaveBeenCalledWith('medicine');
    expect(session.setMode).toHaveBeenCalledTimes(1);
    expect(session.setMode).toHaveBeenCalledWith('manual');
  });

  it('reads a finished answer aloud when server TTS is on and speech is enabled', async () => {
    const { client, connect, tts, emit } = setup({ serverTts: true });
    connect();
    await settle();
    client.text('{"type":"speak","enabled":true}');

    emit({ type: 'answer.done', id: 'a1', text: 'Kafka is a log.' });
    await settle();

    expect(tts.stream).toHaveBeenCalledWith('Kafka is a log.');
    expect(client.binary).toEqual([Buffer.from([1, 2])]);
  });

  it('rejects bad HMAC with 1008 and a blocked user with the payment URL', async () => {
    const bad = setup({ auth: () => { throw new WsAuthError('Bad signature'); } });
    bad.connect();
    expect(bad.client.closedWith).toEqual([1008, 'Bad signature']);

    const blocked = setup({ blocked: true });
    blocked.connect();
    await settle();
    expect(blocked.client.sent).toEqual([{ type: 'error', message: 'Free quota exceeded. Please upgrade to continue.', paymentUrl: 'https://pay' }]);
    expect(blocked.assistants.create).not.toHaveBeenCalled();
  });

  it('reports AI unavailability with its code and marks the saved track failed', async () => {
    const { client, connect, liveTracks } = setup({ events: [{ type: 'final', utteranceId: 'i1', text: 'hi' }], fail: new AiUnavailableError('quota') });
    connect('save=1');
    await settle();
    client.text('end');
    await settle();

    expect(liveTracks.markFailed).toHaveBeenCalledWith('track-1', 'hi');
    expect(client.sent.at(-1)).toEqual({ type: 'error', code: 'ai_unavailable', message: 'AI is unavailable (provider quota exhausted)' });
  });

  it('hides other failure details from the device', async () => {
    const { client, connect } = setup({ fail: new Error('socket hang up at 10.0.0.5') });
    connect();
    await settle();
    client.text('end');
    await settle();

    expect(client.sent.at(-1)).toEqual({ type: 'error', message: 'Live transcription failed' });
  });

  it('closes the session on disconnect', async () => {
    const { gateway, client, connect, session } = setup();
    connect();
    await settle();

    gateway.handleDisconnect(client as never);

    expect(session.close).toHaveBeenCalled();
  });
});
