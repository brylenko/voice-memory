import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';
import { OutboxModule, OutboxStorage } from '@nestjs/outbox';
import { PostgresOutboxStore, fromTypeOrm } from '@nestjs/outbox/postgres';
import { DataSource } from 'typeorm';
import { createTraceMiddleware } from 'loopwarden/nestjs';
import configuration from './config/configuration.ts';
import { AudioTrackEntity } from './audio-track/audio-track.entity.ts';
import { AudioChunkEntity } from './audio-chunk/audio-chunk.entity.ts';
import { UserEntity } from './user/user.entity.ts';
import { AudioIngestModule } from './audio-ingest/audio-ingest.module.ts';
import { QueueModule } from './queue/queue.module.ts';
import { RagModule } from './rag/rag.module.ts';
import { NotificationModule } from './notification/notification.module.ts';
import { CommonModule } from './common/common.module.ts';
import { AiModule } from './ai/ai.module.ts';
import { BillingModule } from './billing/billing.module.ts';
import { StreamingModule } from './streaming/streaming.module.ts';
import { HealthModule } from './health/health.module.ts';
import { AssistantModule } from './assistant/assistant.module.ts';
import { MemoryModule } from './memory/memory.module.ts';

@Module({
  controllers: [],
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get('db.host'),
        port: config.get('db.port'),
        username: config.get('db.username'),
        password: config.get('db.password'),
        database: config.get('db.database'),
        entities: [AudioTrackEntity, AudioChunkEntity, UserEntity],
        // Schema for audio_tracks/audio_chunks is managed by the migration in
        // src/database/migrations (needed for the raw pgvector column/index) —
        // keep synchronize off to avoid TypeORM fighting that migration.
        synchronize: false,
        migrations: ['dist/database/migrations/*.js'],
        env: config.get('env'),
      }),
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        redis: {
          host: config.get('redis.host'),
          port: config.get('redis.port'),
        },
      }),
    }),
    ScheduleModule.forRoot(),
    // Producers call outbox.notify() after commit, so the poll only catches what a crash left behind.
    OutboxModule.forRoot({ isGlobal: true, relay: { pollInterval: '10s' } }),
    CommonModule,
    AiModule,
    BillingModule,
    StreamingModule,
    NotificationModule,
    AudioIngestModule,
    QueueModule,
    RagModule,
    HealthModule,
    AssistantModule,
    MemoryModule,
  ],
  providers: [
    {
      // Outbox messages and consumer inbox live in the "nest_outbox" schema, created by
      // the OutboxSchema migration (migrate: false — schema changes go through migrations).
      provide: PostgresOutboxStore,
      inject: [DataSource, OutboxStorage],
      useFactory: (dataSource: DataSource, storage: OutboxStorage) =>
        new PostgresOutboxStore({ executor: fromTypeOrm(dataSource), migrate: false }, storage),
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(createTraceMiddleware({ label: 'api' }))
      .forRoutes('{*splat}');
  }
}
