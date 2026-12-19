import { OpenAiChatCompletionAdapter } from '../../../../src/ai/adapters/openai-chat-completion.adapter.ts';

function setup(content: string | null | undefined) {
  const create = jest.fn().mockResolvedValue({ choices: content === undefined ? [] : [{ message: { content } }] });
  return { create, adapter: new OpenAiChatCompletionAdapter({ client: { chat: { completions: { create } } } } as never) };
}

describe('OpenAiChatCompletionAdapter', () => {
  const messages = [{ role: 'user' as const, content: 'hi' }];

  it('returns the first choice with temperature 0.2 by default', async () => {
    const { create, adapter } = setup('hello');

    await expect(adapter.complete(messages)).resolves.toBe('hello');
    expect(create).toHaveBeenCalledWith({ model: 'gpt-4o-mini', messages, temperature: 0.2 });
  });

  it('asks for a JSON object when told to', async () => {
    const { create, adapter } = setup('{}');

    await adapter.complete(messages, { temperature: 0, responseFormatJson: true });

    expect(create.mock.calls[0][0]).toMatchObject({ temperature: 0, response_format: { type: 'json_object' } });
  });

  it('returns an empty string when the model sends no content', async () => {
    await expect(setup(null).adapter.complete(messages)).resolves.toBe('');
    await expect(setup(undefined).adapter.complete(messages)).resolves.toBe('');
  });
});
