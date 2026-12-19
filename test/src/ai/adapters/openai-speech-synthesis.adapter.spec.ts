import { AiAvailabilityService, AiUnavailableError } from '../../../../src/ai/ai-availability.ts';
import { OpenAiSpeechSynthesisAdapter } from '../../../../src/ai/adapters/openai-speech-synthesis.adapter.ts';

async function* bytes(...parts: number[][]) { for (const p of parts) yield new Uint8Array(p); }
async function collect(it: AsyncIterable<Buffer>) { const out: Buffer[] = []; for await (const b of it) out.push(b); return out; }

function setup(create: jest.Mock, model = 'gpt-4o-mini-tts') {
  const availability = new AiAvailabilityService();
  const adapter = new OpenAiSpeechSynthesisAdapter({ audio: { speech: { create } } } as never, availability, { model, voice: 'alloy' });
  return { adapter, availability };
}

describe('OpenAiSpeechSynthesisAdapter', () => {
  it('streams PCM chunks as Buffers, with pronunciation instructions', async () => {
    const create = jest.fn().mockResolvedValue({ body: bytes([1, 2], [3]) });
    const { adapter } = setup(create);

    await expect(collect(adapter.stream('hello'))).resolves.toEqual([Buffer.from([1, 2]), Buffer.from([3])]);
    expect(create.mock.calls[0][0]).toMatchObject({ model: 'gpt-4o-mini-tts', voice: 'alloy', input: 'hello', response_format: 'pcm' });
    expect(create.mock.calls[0][0].instructions).toContain('pronounce each word in its own language');
  });

  it('sends no instructions to tts-1 models, which reject them', async () => {
    const create = jest.fn().mockResolvedValue({ body: bytes() });

    await collect(setup(create, 'tts-1-hd').adapter.stream('hi'));

    expect(create.mock.calls[0][0]).not.toHaveProperty('instructions');
  });

  it('yields nothing when the response has no body', async () => {
    await expect(collect(setup(jest.fn().mockResolvedValue({ body: null })).adapter.stream('hi'))).resolves.toEqual([]);
  });

  it('marks AI unavailable when the quota is exhausted', async () => {
    const { adapter, availability } = setup(jest.fn().mockRejectedValue({ error: { type: 'insufficient_quota' }, message: 'no money' }));

    await expect(collect(adapter.stream('hi'))).rejects.toBeInstanceOf(AiUnavailableError);
    expect(availability.isAvailable()).toBe(false);
  });

  it('rethrows other errors', async () => {
    const { adapter, availability } = setup(jest.fn().mockRejectedValue(new Error('boom')));

    await expect(collect(adapter.stream('hi'))).rejects.toThrow('boom');
    expect(availability.isAvailable()).toBe(true);
  });
});
