import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AudioTrackEntity } from '../audio-track/audio-track.entity.ts';
import { DeviceAuthGuard } from '../audio-ingest/adapters/inbound/http/device-auth.guard.ts';
import { UserModule } from '../user/user.module.ts';
import { DayDigestService } from './day-digest.service.ts';
import { MemoryController } from './memory.controller.ts';

@Module({
  imports: [UserModule, TypeOrmModule.forFeature([AudioTrackEntity])],
  controllers: [MemoryController],
  providers: [DayDigestService, DeviceAuthGuard],
  exports: [DayDigestService],
})
export class MemoryModule {}
