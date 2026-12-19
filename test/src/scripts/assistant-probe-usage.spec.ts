// Imported, not the global from jest.setup.js: @types/jest lacks unstable_mockModule.
import { jest } from '@jest/globals';

const OpenAI = jest.fn();
jest.unstable_mockModule('openai', () => ({ default: OpenAI }));

describe('assistant-probe script without a question', () => {
  it('prints usage and exits 1 without calling OpenAI', async () => {
    const argv = process.argv;
    process.argv = ['node', 'assistant-probe.js', '--topic', 'interview_it'];
    // The real exit stops the script; throwing once does the same, and main().catch exits again.
    const exit = jest.spyOn(process, 'exit')
      .mockImplementationOnce((() => { throw new Error('exit'); }) as never)
      .mockImplementation((() => undefined) as never);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await import('../../../src/scripts/assistant-probe.ts');
    await new Promise((r) => setImmediate(r));
    process.argv = argv;

    expect(error.mock.calls[0][0]).toMatch(/^Usage: assistant-probe\.js/);
    expect(exit).toHaveBeenCalledWith(1);
    expect(OpenAI).not.toHaveBeenCalled();
  });
});
