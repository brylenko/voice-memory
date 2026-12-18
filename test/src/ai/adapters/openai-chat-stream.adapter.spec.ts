import { AiAvailabilityService, AiUnavailableError } from '../../../../src/ai/ai-availability.ts';
import { OpenAiChatStreamAdapter } from '../../../../src/ai/adapters/openai-chat-stream.adapter.ts';

async function* chunks(...deltas: (string | undefined)[]) {
  for (const content of deltas) yield { choices: [{ delta: { content } }] };
}
async function collect(it: AsyncIterable<string>) { const out: string[] = []; for await (const t of it) out.push(t); return out; }

function setup(create: jest.Mock, model?: string) {
  const availability = new AiAvailabilityService();
  const config = { get: jest.fn().mockReturnValue(model) };
  const adapter = new OpenAiChatStreamAdapter({ client: { chat: { completions: { create } } } } as never, availability, config as never);
  return { adapter, availability };
}

describe('OpenAiChatStreamAdapter', () => {
  const messages = [{ role: 'user' as const, content: 'hi' }];

  it('yields only non-empty deltas from the configured model', async () => {
    const create = jest.fn().mockResolvedValue(chunks('Hel', undefined, '', 'lo'));
    const { adapter } = setup(create, 'gpt-4o');

    await expect(collect(adapter.stream(messages, { temperature: 0 }))).resolves.toEqual(['Hel', 'lo']);
    expect(create).toHaveBeenCalledWith({ model: 'gpt-4o', messages, temperature: 0, stream: true });
  });

  it('defaults to gpt-4o-mini at temperature 0.3', async () => {
    const create = jest.fn().mockResolvedValue(chunks());
    const { adapter } = setup(create);

    await collect(adapter.stream(messages));

    expect(create.mock.calls[0][0]).toMatchObject({ model: 'gpt-4o-mini', temperature: 0.3 });
  });

  it('marks AI unavailable when the quota is exhausted', async () => {
    const { adapter, availability } = setup(jest.fn().mockRejectedValue(Object.assign(new Error('no money'), { code: 'insufficient_quota' })));

    await expect(collect(adapter.stream(messages))).rejects.toBeInstanceOf(AiUnavailableError);
    expect(availability.isAvailable()).toBe(false);
  });

  it('rethrows other errors and stays available', async () => {
    const { adapter, availability } = setup(jest.fn().mockRejectedValue(new Error('timeout')));

    await expect(collect(adapter.stream(messages))).rejects.toThrow('timeout');
    expect(availability.isAvailable()).toBe(true);
  });
});
