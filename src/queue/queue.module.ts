import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bull';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AudioTrackEntity } from '../audio-track/audio-track.entity.ts';
import { AudioChunkEntity } from '../audio-chunk/audio-chunk.entity.ts';
import { UserEntity } from '../user/user.entity.ts';
import { AudioChunkRepository } from '../audio-chunk/audio-chunk.repository.ts';
import { AudioProcessorProcessor } from './audio-processor.processor.ts';
import { TrackCompletedHandlers } from './track-completed.handlers.ts';
import { OutboxRetentionCron } from './outbox-retention.cron.ts';
import { BackfillTasksCron } from './backfill-tasks.cron.ts';
import { DailyBriefingCron } from './daily-briefing.cron.ts';
import { NotificationModule } from '../notification/notification.module.ts';
import { CommonModule } from '../common/common.module.ts';
import { AiModule } from '../ai/ai.module.ts';
import { BillingModule } from '../billing/billing.module.ts';
import { AUDIO_RETRIEVAL_PORT } from './ports/audio-retrieval.port.ts';
import { LocalDiskRetrievalAdapter } from './adapters/local-disk-retrieval.adapter.ts';
import { S3RetrievalAdapter } from './adapters/s3-retrieval.adapter.ts';
import { TelegramApiClient } from '../audio-ingest/adapters/inbound/telegram/telegram-api.client.ts';
import { AUDIO_PROCESSING_QUEUE_PORT } from '../audio-ingest/application/ports/outbound/audio-processing-queue.port.ts';
import { BullMqAudioQueueAdapter } from '../audio-ingest/adapters/outbound/queue/bullmq-audio-queue.adapter.ts';
import { AUDIO_STORAGE_PORT } from '../audio-ingest/application/ports/outbound/audio-storage.port.ts';
import { LocalDiskStorageAdapter } from '../audio-ingest/adapters/outbound/storage/local-disk-storage.adapter.ts';
import { S3AudioStorageAdapter } from '../audio-ingest/adapters/outbound/storage/s3-audio-storage.adapter.ts';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'audio-processing' }),
    TypeOrmModule.forFeature([AudioTrackEntity, AudioChunkEntity, UserEntity]),
    NotificationModule,
    CommonModule,
    AiModule,
    BillingModule,
  ],
  providers: [
    AudioProcessorProcessor,
    TrackCompletedHandlers,
    OutboxRetentionCron,
    BackfillTasksCron,
    DailyBriefingCron,
    AudioChunkRepository,
    TelegramApiClient,
    LocalDiskRetrievalAdapter,
    S3RetrievalAdapter,
    LocalDiskStorageAdapter,
    S3AudioStorageAdapter,
    BullMqAudioQueueAdapter,
    { provide: AUDIO_PROCESSING_QUEUE_PORT, useExisting: BullMqAudioQueueAdapter },
    {
      provide: AUDIO_RETRIEVAL_PORT,
      inject: [ConfigService, LocalDiskRetrievalAdapter, S3RetrievalAdapter],
      useFactory: (config: ConfigService, local: LocalDiskRetrievalAdapter, s3: S3RetrievalAdapter) =>
        config.get<string>('storageDriver') === 's3' ? s3 : local,
    },
    {
      // Same STORAGE_DRIVER selection as AudioIngestModule — BackfillTasksCron
      // uses this to check S3 object existence during C2 abandoned-upload reconciliation.
      provide: AUDIO_STORAGE_PORT,
      inject: [ConfigService, LocalDiskStorageAdapter, S3AudioStorageAdapter],
      useFactory: (config: ConfigService, local: LocalDiskStorageAdapter, s3: S3AudioStorageAdapter) =>
        config.get<string>('storageDriver') === 's3' ? s3 : local,
    },
  ],
  // The 'audio-processing' queue, so HealthModule pings the Redis connection the processor uses.
  exports: [BullModule],
})
export class QueueModule {}
