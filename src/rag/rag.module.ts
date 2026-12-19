import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SearchController } from './rag.controller.ts';
import { RagService } from './rag.service.ts';
import { AudioChunkRepository } from '../audio-chunk/audio-chunk.repository.ts';
import { AiModule } from '../ai/ai.module.ts';
import { UserEntity } from '../user/user.entity.ts';
import { DeviceAuthGuard } from '../audio-ingest/adapters/inbound/http/device-auth.guard.ts';

@Module({
  imports: [AiModule, TypeOrmModule.forFeature([UserEntity])],
  controllers: [SearchController],
  providers: [RagService, AudioChunkRepository, DeviceAuthGuard],
  exports: [RagService],
})
export class RagModule {}
