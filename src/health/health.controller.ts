import { Controller, Get } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorService,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';
import { type Queue } from 'bull';
import { EventLoopMonitorService } from './event-loop-monitor.service.js';

@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    private readonly indicator: HealthIndicatorService,
    @InjectQueue('audio-processing') private readonly queue: Queue,
    private readonly eventLoop: EventLoopMonitorService,
  ) {}

  @Get()
  @HealthCheck()
  check() {
    return this.health.check([
      () => this.db.pingCheck('database').withTimeout('1.5s'),
      // Bull keeps every job in Redis: without it uploads can't be processed.
      // The timeout matters: ioredis queues commands while reconnecting, so a
      // dead Redis makes ping() hang rather than reject.
      () => this.indicator.check('redis').attempt(() => this.queue.client.ping()).withTimeout('1.5s'),
      () => this.eventLoopInfo(),
    ]);
  }

  /** Informational only: never fails the check. */
  private eventLoopInfo() {
    const snap = this.eventLoop.latest;
    return this.indicator.check('eventLoop').up(
      snap ? { p50: snap.p50, p95: snap.p95, p99: snap.p99, max: snap.max } : {},
    );
  }
}
