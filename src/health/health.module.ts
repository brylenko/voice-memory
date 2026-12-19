import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller.ts';
import { EventLoopMonitorService } from './event-loop-monitor.service.ts';
import { QueueModule } from '../queue/queue.module.ts';

@Module({
  imports: [TerminusModule, QueueModule],
  controllers: [HealthController],
  providers: [EventLoopMonitorService],
})
export class HealthModule {}
