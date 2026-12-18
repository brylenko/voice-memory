import { Controller, Get, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { InjectDataSource } from '@nestjs/typeorm';
import { HealthCheck, HealthCheckService, HealthIndicatorService } from '@nestjs/terminus';
import type { DataSource } from 'typeorm';
import { type Queue } from 'bull';
import { EventLoopMonitorService } from './event-loop-monitor.service.js';

@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(
    private readonly health: HealthCheckService,
    private readonly indicator: HealthIndicatorService,
    @InjectDataSource() private readonly db: DataSource,
    @InjectQueue('audio-processing') private readonly queue: Queue,
    private readonly eventLoop: EventLoopMonitorService,
  ) {}

  @Get()
  @HealthCheck()
  check() {
    return this.health.check([
      () => this.dependency('database', () => this.db.query('SELECT 1')),
      // Bull keeps every job in Redis: without it uploads can't be processed.
      // The timeout matters: ioredis queues commands while reconnecting, so a
      // dead Redis makes ping() hang rather than reject.
      () => this.dependency('redis', () => this.queue.client.ping()),
      () => this.eventLoopInfo(),
    ]);
  }

  /**
   * /health is public: the driver's error text (internal host, DB user) goes
   * to the log, the response only says the dependency is unavailable.
   */
  private dependency(key: string, ping: () => Promise<unknown>) {
    return this.indicator.check(key).attempt(ping).withTimeout('1.5s').withFailureData((err) => {
      this.logger.warn(`${key} check failed: ${(err as Error).message}`);
      return { message: 'unavailable' };
    });
  }

  /** Informational only: never fails the check. */
  private eventLoopInfo() {
    const snap = this.eventLoop.latest;
    return this.indicator.check('eventLoop').up(
      snap ? { p50: snap.p50, p95: snap.p95, p99: snap.p99, max: snap.max } : {},
    );
  }
}
