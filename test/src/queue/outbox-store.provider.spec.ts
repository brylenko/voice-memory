import { Test } from '@nestjs/testing';
import { OutboxModule, OutboxStorage } from '@nestjs/outbox';
import { PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { DataSource } from 'typeorm';
import { outboxStoreProvider } from '../../../src/queue/outbox-store.provider.ts';
import { dataSource } from '../../../src/data-source.ts';

describe('outboxStoreProvider', () => {
  it('registers a Postgres store as the outbox message store', async () => {
    // compile() only: init() would connect to Postgres to check the schema.
    const app = await Test.createTestingModule({
      imports: [OutboxModule.forRoot({ relay: { enabled: false } })],
      providers: [{ provide: DataSource, useValue: dataSource }, outboxStoreProvider],
    }).compile();

    expect(app.get(OutboxStorage).messages).toBeInstanceOf(PostgresOutboxStore);
  });
});
