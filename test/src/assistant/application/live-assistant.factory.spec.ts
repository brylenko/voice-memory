import { LiveAssistantFactory } from '../../../../src/assistant/application/live-assistant.factory.ts';
import { LiveAssistantSession } from '../../../../src/assistant/application/live-assistant.session.ts';

function depsOf(config: Record<string, unknown>) {
  const chat = { stream: jest.fn() };
  const memory = { findRelevant: jest.fn() };
  const recall = { recall: jest.fn() };
  const factory = new LiveAssistantFactory(chat as never, memory as never, recall as never, { get: (k: string) => config[k] } as never);
  const session = factory.create({} as never, jest.fn());
  expect(session).toBeInstanceOf(LiveAssistantSession);
  return { deps: (session as unknown as { deps: Record<string, unknown> }).deps, chat, memory, recall };
}

describe('LiveAssistantFactory', () => {
  it('gives the session memory and recall by default', () => {
    const { deps, chat, memory, recall } = depsOf({});

    expect(deps).toMatchObject({ chat, memory, recall });
    expect(deps.debugText).toBeUndefined();
  });

  it('leaves memory out when memory lookup is off', () => {
    const { deps } = depsOf({ 'assistant.memoryLookup': false });

    expect(deps.memory).toBeNull();
    expect(deps.recall).toBeNull();
  });

  it('logs the text only when debug logging is on', () => {
    expect(depsOf({ 'assistant.debugLogText': true }).deps.debugText).toEqual(expect.any(Function));
  });
});
