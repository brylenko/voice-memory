import { OpenAiTranscriptionAdapter } from '../../../../src/ai/adapters/openai-transcription.adapter.ts';

function setup() {
  const create = jest.fn().mockResolvedValue({ text: 'hello world' });
  return { create, adapter: new OpenAiTranscriptionAdapter({ client: { audio: { transcriptions: { create } } } } as never) };
}

describe('OpenAiTranscriptionAdapter', () => {
  it('sends the audio and returns the text', async () => {
    const { create, adapter } = setup();

    await expect(adapter.transcribe(Buffer.from('audio'), 'memo.m4a')).resolves.toBe('hello world');

    const req = create.mock.calls[0][0];
    expect(req.model).toBe('gpt-4o-mini-transcribe');
    expect(req.file.name).toBe('memo.m4a');
  });

  it('renames Telegram .oga voice notes to .ogg, which OpenAI accepts', async () => {
    const { create, adapter } = setup();

    await adapter.transcribe(Buffer.from('audio'), 'voice.oga');

    expect(create.mock.calls[0][0].file.name).toBe('voice.ogg');
  });

  it('names the file audio.ogg without a hint', async () => {
    const { create, adapter } = setup();

    await adapter.transcribe(Buffer.from('audio'));

    expect(create.mock.calls[0][0].file.name).toBe('audio.ogg');
  });
});
