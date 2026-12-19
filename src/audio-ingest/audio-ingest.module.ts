import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';
import { AudioTrackEntity } from '../audio-track/audio-track.entity.ts';
import { UserEntity } from '../user/user.entity.ts';
import { BillingModule } from '../billing/billing.module.ts';
import { RagModule } from '../rag/rag.module.ts';

// application core
import { IngestAudioService } from './application/ingest-audio.service.ts';
import { INGEST_AUDIO_USE_CASE } from './application/ports/inbound/ingest-audio.use-case.ts';
import { RequestUploadService } from './application/request-upload.service.ts';
import { REQUEST_UPLOAD_USE_CASE } from './application/ports/inbound/request-upload.use-case.ts';
import { CompleteUploadService } from './application/complete-upload.service.ts';
import { COMPLETE_UPLOAD_USE_CASE } from './application/ports/inbound/complete-upload.use-case.ts';
import { AUDIO_METADATA_PORT } from './application/ports/outbound/audio-metadata.port.ts';
import { AUDIO_STORAGE_PORT } from './application/ports/outbound/audio-storage.port.ts';
import { AUDIO_TRACK_WRITER_PORT } from './application/ports/outbound/audio-track-writer.port.ts';
import { AUDIO_PROCESSING_QUEUE_PORT } from './application/ports/outbound/audio-processing-queue.port.ts';

// outbound adapters (driven)
import { MusicMetadataAdapter } from './adapters/outbound/metadata/music-metadata.adapter.ts';
import { LocalDiskStorageAdapter } from './adapters/outbound/storage/local-disk-storage.adapter.ts';
import { S3AudioStorageAdapter } from './adapters/outbound/storage/s3-audio-storage.adapter.ts';
import { TypeOrmAudioTrackWriterAdapter } from './adapters/outbound/persistence/typeorm-audio-track-writer.adapter.ts';
import { BullMqAudioQueueAdapter } from './adapters/outbound/queue/bullmq-audio-queue.adapter.ts';

// inbound adapters (driving)
import { UploadController } from './adapters/inbound/http/upload.controller.ts';
import { LocalUploadController } from './adapters/inbound/http/local-upload.controller.ts';
import { DeviceAuthGuard } from './adapters/inbound/http/device-auth.guard.ts';
import { TelegramWebhookController } from './adapters/inbound/telegram/telegram-webhook.controller.ts';
import { TelegramWebhookGuard } from './adapters/inbound/telegram/telegram-webhook.guard.ts';
import { TelegramApiClient } from './adapters/inbound/telegram/telegram-api.client.ts';
import { TasksService } from './adapters/inbound/telegram/tasks.service.ts';
import { CalendarCallbackService } from './adapters/inbound/telegram/calendar-callback.service.ts';
import { GoogleModule } from '../google/google.module.ts';

/**
 * Composition root for the "ingest a recording" hexagon.
 *
 * To add a new input channel (WhatsApp, a browser recorder, ...):
 *   1. add a value to AudioSourceChannel
 *   2. write a new inbound adapter (controller/handler) that builds an
 *      IngestAudioCommand and calls INGEST_AUDIO_USE_CASE
 *   3. register it in `controllers` below
 * Nothing in application/* needs to change.
 *
 * To swap an outbound concern (e.g. disk -> S3 storage, mock -> real billing):
 *   change the `useClass` binding for that port below. Nothing else changes.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([AudioTrackEntity, UserEntity]),
    BullModule.registerQueue({ name: 'audio-processing' }),
    BillingModule,
    RagModule,
    GoogleModule,
  ],
  controllers: [UploadController, LocalUploadController, TelegramWebhookController],
  providers: [
    // driving (inbound) adapters' own dependencies
    DeviceAuthGuard,
    TelegramWebhookGuard,
    TelegramApiClient,
    TasksService,
    CalendarCallbackService,

    // application core
    { provide: INGEST_AUDIO_USE_CASE, useClass: IngestAudioService },
    { provide: REQUEST_UPLOAD_USE_CASE, useClass: RequestUploadService },
    { provide: COMPLETE_UPLOAD_USE_CASE, useClass: CompleteUploadService },

    // driven (outbound) adapters bound to their ports
    { provide: AUDIO_METADATA_PORT, useClass: MusicMetadataAdapter },
    LocalDiskStorageAdapter,
    S3AudioStorageAdapter,
    {
      // STORAGE_DRIVER=local|s3 picks which concrete adapter satisfies the port.
      // Both classes stay normal, fully-DI'd providers above; this factory just
      // chooses between two already-constructed instances.
      provide: AUDIO_STORAGE_PORT,
      inject: [ConfigService, LocalDiskStorageAdapter, S3AudioStorageAdapter],
      useFactory: (config: ConfigService, local: LocalDiskStorageAdapter, s3: S3AudioStorageAdapter) =>
        config.get<string>('storageDriver') === 's3' ? s3 : local,
    },
    { provide: AUDIO_TRACK_WRITER_PORT, useClass: TypeOrmAudioTrackWriterAdapter },
    { provide: AUDIO_PROCESSING_QUEUE_PORT, useClass: BullMqAudioQueueAdapter },
  ],
})
export class AudioIngestModule {}
