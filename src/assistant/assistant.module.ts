import { Module } from '@nestjs/common';
import { UserModule } from '../user/user.module.js';
import { StreamingModule } from '../streaming/streaming.module.js';
import { AudioChunkRepository } from '../audio-chunk/audio-chunk.repository.js';
import { AssistantGateway } from './adapters/inbound/ws/assistant.gateway.js';
import { RagMemoryContextAdapter } from './adapters/outbound/rag-memory-context.adapter.js';
import { LiveAssistantFactory } from './application/live-assistant.factory.js';
import { MEMORY_CONTEXT_PORT } from './application/ports/memory-context.port.js';
import { MEMORY_RECALL_PORT } from './application/ports/memory-recall.port.js';
import { RagMemoryRecallAdapter } from './adapters/outbound/rag-memory-recall.adapter.js';
import { RagModule } from '../rag/rag.module.js';
import { MemoryModule } from '../memory/memory.module.js';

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
