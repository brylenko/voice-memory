import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AudioTrackEntity } from '../audio-track/audio-track.entity.js';
import { DeviceAuthGuard } from '../audio-ingest/adapters/inbound/http/device-auth.guard.js';
import { UserModule } from '../user/user.module.js';
import { DayDigestService } from './day-digest.service.js';
import { MemoryController } from './memory.controller.js';

@Module({
  imports: [UserModule, TypeOrmModule.forFeature([AudioTrackEntity])],
  controllers: [MemoryController],
  providers: [DayDigestService, DeviceAuthGuard],
  exports: [DayDigestService],
})
export class MemoryModule {}
