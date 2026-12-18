import { Module } from '@nestjs/common';
import { UserModule } from '../user/user.module.ts';
import { StreamingModule } from '../streaming/streaming.module.ts';
import { AudioChunkRepository } from '../audio-chunk/audio-chunk.repository.ts';
import { AssistantGateway } from './adapters/inbound/ws/assistant.gateway.ts';
import { RagMemoryContextAdapter } from './adapters/outbound/rag-memory-context.adapter.ts';
import { LiveAssistantFactory } from './application/live-assistant.factory.ts';
import { MEMORY_CONTEXT_PORT } from './application/ports/memory-context.port.ts';
import { MEMORY_RECALL_PORT } from './application/ports/memory-recall.port.ts';
import { RagMemoryRecallAdapter } from './adapters/outbound/rag-memory-recall.adapter.ts';
import { RagModule } from '../rag/rag.module.ts';
import { MemoryModule } from '../memory/memory.module.ts';

/**
 * Real-time "answer mode": listen → split into utterances → stream short
 * answers back. Composition root for the assistant hexagon.
 */
@Module({
  imports: [UserModule, StreamingModule, RagModule, MemoryModule],
  providers: [
    AssistantGateway,
    LiveAssistantFactory,
    AudioChunkRepository,
    { provide: MEMORY_CONTEXT_PORT, useClass: RagMemoryContextAdapter },
    { provide: MEMORY_RECALL_PORT, useClass: RagMemoryRecallAdapter },
  ],
})
export class AssistantModule {}
