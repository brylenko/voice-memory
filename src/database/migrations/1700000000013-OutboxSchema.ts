import { MigrationInterface, QueryRunner } from 'typeorm';
import { PostgresOutboxStore } from '@nestjs/outbox/postgres';

/**
 * Schema "nest_outbox" for @nestjs/outbox's PostgresOutboxStore (messages,
 * dead letters, consumer inbox). The SQL comes from the package, pinned to
 * schema version 1: when an @nestjs/outbox upgrade raises
 * PostgresOutboxStore.schemaVersion, add a migration with { from: 1, to: N } —
 * the store runs with migrate: false and refuses to start on an old schema.
 */
export class OutboxSchema1700000000013 implements MigrationInterface {
  async up(qr: QueryRunner): Promise<void> {
    await qr.query(PostgresOutboxStore.migrationSql({ from: 0, to: 1 }));
  }

  async down(qr: QueryRunner): Promise<void> {
    await qr.query(`DROP SCHEMA "nest_outbox" CASCADE`);
  }
}
