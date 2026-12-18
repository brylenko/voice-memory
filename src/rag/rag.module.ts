import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SearchController } from './rag.controller.js';
import { RagService } from './rag.service.js';
import { AudioChunkRepository } from '../audio-chunk/audio-chunk.repository.js';
import { AiModule } from '../ai/ai.module.js';
import { UserEntity } from '../user/user.entity.js';
import { DeviceAuthGuard } from '../audio-ingest/adapters/inbound/http/device-auth.guard.js';

@Module({
  imports: [AiModule, TypeOrmModule.forFeature([UserEntity])],
  controllers: [SearchController],
  providers: [RagService, AudioChunkRepository, DeviceAuthGuard],
  exports: [RagService],
})
export class RagModule {}
