import type { OutboxInbox } from '@nestjs/outbox';
import { OutboxRetentionCron } from '../../../src/queue/outbox-retention.cron.ts';

describe('OutboxRetentionCron', () => {
  it('prunes inbox records older than 30 days', async () => {
    const inbox = { prune: jest.fn().mockResolvedValue(42) };

    await new OutboxRetentionCron(inbox as unknown as OutboxInbox).run();

    expect(inbox.prune).toHaveBeenCalledWith('30d');
  });
});
