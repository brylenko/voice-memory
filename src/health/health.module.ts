import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller.js';
import { EventLoopMonitorService } from './event-loop-monitor.service.js';

@Module({
  imports: [TerminusModule, BullModule.registerQueue({ name: 'audio-processing' })],
  controllers: [HealthController],
  providers: [EventLoopMonitorService],
})
export class HealthModule {}
