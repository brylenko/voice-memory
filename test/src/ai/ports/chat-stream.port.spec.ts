import { CHAT_STREAM_PORT, type ChatStreamPort } from '../../../../src/ai/ports/chat-stream.port.ts';
import { AiModule } from '../../../../src/ai/ai.module.ts';
import { AiAvailabilityService } from '../../../../src/ai/ai-availability.ts';
import { OpenAiChatStreamAdapter } from '../../../../src/ai/adapters/openai-chat-stream.adapter.ts';
import { OpenAiWebSearchChatStreamAdapter } from '../../../../src/ai/adapters/openai-web-search-chat-stream.adapter.ts';
import { providerFor } from '../../../support/module-providers.ts';

describe('CHAT_STREAM_PORT', () => {
  const build = (webSearch: boolean) => {
    const config = { get: (k: string) => ({ 'assistant.webSearch': webSearch, 'assistant.model': 'gpt-4o' })[k] };
    const plain = {} as OpenAiChatStreamAdapter;
    const { useFactory } = providerFor(AiModule, CHAT_STREAM_PORT);
    const port = (useFactory as (...a: unknown[]) => ChatStreamPort)(config, { client: {} }, new AiAvailabilityService(), plain);
    return { port, plain };
  };

  it('answers with web search when it is on', () => {
    expect(build(true).port).toBeInstanceOf(OpenAiWebSearchChatStreamAdapter);
  });

  it('falls back to the plain chat stream when it is off', () => {
    const { port, plain } = build(false);
    expect(port).toBe(plain);
  });

  it('is implemented by both adapters', () => {
    // Compile-time: tsc fails here if an adapter stops matching the port.
    const ports: ChatStreamPort[] = [{} as OpenAiChatStreamAdapter, {} as OpenAiWebSearchChatStreamAdapter];
    expect(ports).toHaveLength(2);
  });
});
