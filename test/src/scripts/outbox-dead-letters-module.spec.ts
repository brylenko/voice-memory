import { Test } from '@nestjs/testing';
import { OutboxDeadLetters, OutboxStorage } from '@nestjs/outbox';
import { PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { DeadLettersCliModule } from '../../../src/scripts/outbox-dead-letters.ts';

describe('DeadLettersCliModule', () => {
  it('gives the dead-letters command the Postgres outbox store, not the in-memory default', async () => {
    // compile() only: init() would connect to Postgres to check the schema.
    const app = await Test.createTestingModule({ imports: [DeadLettersCliModule] }).compile();

    expect(app.get(OutboxDeadLetters)).toBeInstanceOf(OutboxDeadLetters);
    expect(app.get(OutboxStorage).messages).toBe(app.get(PostgresOutboxStore));
  });
});
