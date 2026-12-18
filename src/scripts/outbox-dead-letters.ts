/**
 * Lists, requeues or purges outbox dead letters (run with no arguments for usage). A dead
 * billing message is unbilled usage, so nothing deletes them on a timer. Requeue only moves a
 * message back to the outbox: the running server's relay delivers it, and consumers that
 * already succeeded skip it.
 */
import 'reflect-metadata';
import { pathToFileURL } from 'node:url';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { OutboxDeadLetters, OutboxModule, OutboxStorage } from '@nestjs/outbox';
import { PostgresOutboxStore, fromTypeOrm } from '@nestjs/outbox/postgres';
import { DataSource } from 'typeorm';
import { dataSource } from '../data-source.ts';

const USAGE =
  'Usage: outbox-dead-letters.js list [--topic <topic>] | requeue <id...> | requeue --all | purge <id...>';

type DeadLetterOps = Pick<OutboxDeadLetters, 'list' | 'requeue' | 'purge'>;

/** Returns the process exit code. */
export async function runDeadLetterCommand(
  args: string[],
  deadLetters: DeadLetterOps,
  print: (line: string) => void,
): Promise<number> {
  const [command, ...rest] = args;
  const ids = rest.filter((a) => !a.startsWith('--'));

  if (command === 'list') {
    const i = rest.indexOf('--topic');
    const letters = await deadLetters.list({ topic: i >= 0 ? rest[i + 1] : undefined, limit: 500 });
    for (const l of letters) {
      print(`${l.id}  ${l.topic}  key=${l.key}  ${l.reason}  failed=${new Date(l.failedAt).toISOString()}  attempts=${l.attempts}  ${l.lastError ?? ''}`);
    }
    print(`${letters.length} dead letter(s)`);
    return 0;
  }
  if (command === 'requeue' && rest.includes('--all')) {
    print(`requeued ${await deadLetters.requeue({ all: true })}`);
    return 0;
  }
  // Purge has no --all on purpose: dropping a billing message drops a charge.
  if ((command === 'requeue' || command === 'purge') && ids.length > 0) {
    print(`${command}d ${await deadLetters[command](ids)}`);
    return 0;
  }
  print(USAGE);
  return 1;
}

@Module({
  imports: [OutboxModule.forRoot({ relay: { enabled: false } })],
  providers: [
    { provide: DataSource, useValue: dataSource },
    {
      provide: PostgresOutboxStore,
      inject: [DataSource, OutboxStorage],
      useFactory: (ds: DataSource, storage: OutboxStorage) =>
        new PostgresOutboxStore({ executor: fromTypeOrm(ds), migrate: false }, storage),
    },
  ],
})
export class DeadLettersCliModule {}

async function main(): Promise<void> {
  await dataSource.initialize();
  const app = await NestFactory.createApplicationContext(DeadLettersCliModule, { logger: ['error', 'warn'] });
  try {
    process.exitCode = await runDeadLetterCommand(process.argv.slice(2), app.get(OutboxDeadLetters), console.log);
  } finally {
    await app.close();
    await dataSource.destroy();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error('outbox-dead-letters failed:', error);
    process.exit(1);
  });
}
