import { MEMORY_RECALL_PORT, type MemoryRecallPort } from '../../../../../src/assistant/application/ports/memory-recall.port.ts';
import { AssistantModule } from '../../../../../src/assistant/assistant.module.ts';
import { RagMemoryRecallAdapter } from '../../../../../src/assistant/adapters/outbound/rag-memory-recall.adapter.ts';
import { providerFor } from '../../../../support/module-providers.ts';

describe('MEMORY_RECALL_PORT', () => {
  it('is bound to the RAG recall adapter, which implements the port', () => {
    expect(providerFor(AssistantModule, MEMORY_RECALL_PORT).useClass).toBe(RagMemoryRecallAdapter);
    const port: MemoryRecallPort = {} as RagMemoryRecallAdapter; // tsc checks the adapter matches
    expect(port).toBeDefined();
  });
});
