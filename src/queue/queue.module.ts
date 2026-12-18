import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bull';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AudioTrackEntity } from '../audio-track/audio-track.entity.js';
import { AudioChunkEntity } from '../audio-chunk/audio-chunk.entity.js';
import { UserEntity } from '../user/user.entity.js';
import { AudioChunkRepository } from '../audio-chunk/audio-chunk.repository.js';
import { AudioProcessorProcessor } from './audio-processor.processor.js';
import { TrackCompletedHandlers } from './track-completed.handlers.js';
import { OutboxRetentionCron } from './outbox-retention.cron.js';
import { BackfillTasksCron } from './backfill-tasks.cron.js';
import { DailyBriefingCron } from './daily-briefing.cron.js';
import { NotificationModule } from '../notification/notification.module.js';
import { CommonModule } from '../common/common.module.js';
import { AiModule } from '../ai/ai.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { AUDIO_RETRIEVAL_PORT } from './ports/audio-retrieval.port.js';
import { LocalDiskRetrievalAdapter } from './adapters/local-disk-retrieval.adapter.js';
import { S3RetrievalAdapter } from './adapters/s3-retrieval.adapter.js';
import { TelegramApiClient } from '../audio-ingest/adapters/inbound/telegram/telegram-api.client.js';
import { AUDIO_PROCESSING_QUEUE_PORT } from '../audio-ingest/application/ports/outbound/audio-processing-queue.port.js';
import { BullMqAudioQueueAdapter } from '../audio-ingest/adapters/outbound/queue/bullmq-audio-queue.adapter.js';
import { AUDIO_STORAGE_PORT } from '../audio-ingest/application/ports/outbound/audio-storage.port.js';
import { LocalDiskStorageAdapter } from '../audio-ingest/adapters/outbound/storage/local-disk-storage.adapter.js';
import { S3AudioStorageAdapter } from '../audio-ingest/adapters/outbound/storage/s3-audio-storage.adapter.js';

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
