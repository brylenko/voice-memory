import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller.js';
import { EventLoopMonitorService } from './event-loop-monitor.service.js';
import { QueueModule } from '../queue/queue.module.js';

@Module({
  imports: [TerminusModule, QueueModule],
  controllers: [HealthController],
  providers: [EventLoopMonitorService],
})
export class HealthModule {}
