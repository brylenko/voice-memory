import type { Provider } from '@nestjs/common';
import { OutboxStorage } from '@nestjs/outbox';
import { PostgresOutboxStore, fromTypeOrm } from '@nestjs/outbox/postgres';
import { DataSource } from 'typeorm';

/**
 * The outbox store shared by the server and the dead-letters CLI. Messages and the consumer inbox
 * live in the "nest_outbox" schema, created by the OutboxSchema migration (migrate: false).
 */
export const outboxStoreProvider: Provider = {
  provide: PostgresOutboxStore,
  inject: [DataSource, OutboxStorage],
  useFactory: (dataSource: DataSource, storage: OutboxStorage) =>
    new PostgresOutboxStore({ executor: fromTypeOrm(dataSource), migrate: false }, storage),
};
