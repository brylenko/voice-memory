import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { OutboxInbox } from '@nestjs/outbox';

/**
 * @nestjs/outbox deletes nothing on its own: every completed track leaves one
 * inbox row per consumer. Dead letters are kept on purpose — they hold unbilled
 * minutes and unsent summaries, and need a human to requeue or drop them.
 */
@Injectable()
export class OutboxRetentionCron {
  private readonly logger = new Logger(OutboxRetentionCron.name);

  constructor(private readonly inbox: OutboxInbox) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async run(): Promise<void> {
    const pruned = await this.inbox.prune('30d');
    this.logger.log(`pruned ${pruned} outbox inbox records older than 30 days`);
  }
}
