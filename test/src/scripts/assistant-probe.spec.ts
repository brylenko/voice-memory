// Imported, not the global from jest.setup.js: @types/jest lacks unstable_mockModule.
import { jest } from '@jest/globals';

const create = jest.fn<(req: { model: string; messages: Array<{ role: string; content: string }> }) => Promise<unknown>>()
  .mockResolvedValue({ choices: [{ message: { content: '**SOLID**: five principles' } }] });
const OpenAI = jest.fn(() => ({ chat: { completions: { create } } }));
const webSearch = jest.fn();
jest.unstable_mockModule('openai', () => ({ default: OpenAI }));
jest.unstable_mockModule('../../../src/ai/adapters/openai-web-search-chat-stream.adapter.ts', () => ({
  OpenAiWebSearchChatStreamAdapter: webSearch,
}));

describe('assistant-probe script', () => {
  it('asks the chosen model with the production prompt and prints plain text', async () => {
    const argv = process.argv;
    process.argv = ['node', 'assistant-probe.js', 'what is SOLID', '--model', 'gpt-4o', '--no-search'];
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);

    await import('../../../src/scripts/assistant-probe.ts');
    await new Promise((r) => setImmediate(r));
    process.argv = argv;

    const req = create.mock.calls[0][0];
    expect(req.model).toBe('gpt-4o');
    expect(req.messages[0].role).toBe('system');
    expect(req.messages.at(-1)?.content).toContain('what is SOLID');
    expect(webSearch).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('SOLID: five principles');
  });
});
