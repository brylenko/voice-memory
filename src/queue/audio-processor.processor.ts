import { InjectQueue, OnQueueFailed, Process, Processor } from '@nestjs/bull';
import { Inject, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, Repository } from 'typeorm';
import type { Job, Queue } from 'bull';
import { Outbox } from '@nestjs/outbox';
import { AudioTrackEntity, AudioTrackStatus } from '../audio-track/audio-track.entity.js';
import { AudioChunkRepository } from '../audio-chunk/audio-chunk.repository.js';
import { chunkTextBySentence, dayOfWeekOf } from '../common/services/text-chunker.util.js';
import { AUDIO_RETRIEVAL_PORT, type AudioRetrievalPort } from './ports/audio-retrieval.port.js';
import { TRANSCRIPTION_PORT, type TranscriptionPort } from '../ai/ports/transcription.port.js';
import { EMBEDDING_PORT, type EmbeddingPort } from '../ai/ports/embedding.port.js';
import { SUMMARIZATION_PORT, type SummarizationPort, SummaryTemplate } from '../ai/ports/summarization.port.js';
import type { AudioProcessingJob } from './audio-processing-job.interface.js';
import { UserEntity } from '../user/user.entity.js';
import { EncryptionService } from '../common/services/encryption.service.js';
import { TRACK_COMPLETED_TOPIC, type TrackCompletedPayload } from './track-completed.event.js';

@Processor('audio-processing')
export class AudioProcessorProcessor {
  private readonly logger = new Logger(AudioProcessorProcessor.name);

  constructor(
    @InjectRepository(AudioTrackEntity)
    private readonly trackRepo: Repository<AudioTrackEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    private readonly chunkRepo: AudioChunkRepository,
    @InjectQueue('audio-processing') private readonly queue: Queue,
    @Inject(AUDIO_RETRIEVAL_PORT) private readonly retrieval: AudioRetrievalPort,
    @Inject(TRANSCRIPTION_PORT) private readonly transcription: TranscriptionPort,
    @Inject(EMBEDDING_PORT) private readonly embedding: EmbeddingPort,
    @Inject(SUMMARIZATION_PORT) private readonly summarization: SummarizationPort,
    private readonly encryption: EncryptionService,
    private readonly outbox: Outbox<EntityManager>,
  ) {}

  @Process({ name: 'process-audio-track', concurrency: 5 })
  async handleProcessAudioTrack(job: Job<AudioProcessingJob>): Promise<void> {
    const { trackId, storageKey, userId } = job.data;

    try {
      if (job.attemptsMade === 0) {
        await this.trackRepo.update(trackId, { status: AudioTrackStatus.PROCESSING });
      }

      // --- Step A: download audio ---
      this.logger.log(`[${trackId}] A: downloading audio (key=${storageKey})`);
      const t0 = Date.now();
      const audioBuffer = await this.retrieval.getBuffer(storageKey);
      this.logger.log(`[${trackId}] A: downloaded ${audioBuffer.length} bytes in ${Date.now() - t0}ms`);

      // --- Step B: STT (skipped if already transcribed by inbound adapter) ---
      let fullText: string;
      if (job.data.preTranscribedText) {
        fullText = job.data.preTranscribedText;
        this.logger.log(`[${trackId}] B: using pre-transcribed text (${fullText.length} chars) — skipping STT`);
      } else {
        const fileName = storageKey.split('/').pop() ?? 'audio.ogg';
        this.logger.log(`[${trackId}] B: transcribing (file=${fileName})`);
        const t1 = Date.now();
        fullText = await this.transcription.transcribe(audioBuffer, fileName);
        this.logger.log(`[${trackId}] B: transcription done in ${Date.now() - t1}ms — ${fullText.length} chars`);
        this.logger.debug(`[${trackId}] B: preview: ${fullText.slice(0, 200)}`);
      }

      // --- Step C: chunk + embed for RAG (parallel with summarization) ---
      // --- Step D: summarize with auto-detected template ---
      const VALID_TEMPLATES = new Set<string>(Object.values(SummaryTemplate));
      const detected = job.data.detectedTemplate;
      const template: SummaryTemplate = detected && VALID_TEMPLATES.has(detected)
        ? (detected as SummaryTemplate)
        : SummaryTemplate.Meeting;
      this.logger.log(`[${trackId}] C+D: embedding + summarize (template=${template}) in parallel`);
      const t2 = Date.now();
      const track = await this.trackRepo.findOneByOrFail({ id: trackId });
      const [result] = await Promise.all([
        this.summarization.summarize(fullText, template, track.createdAt),
        this.embedAndStoreChunks(trackId, userId, fullText),
      ]);
      const { summaries, tags, eventDate } = result;
      this.logger.log(`[${trackId}] C+D: done in ${Date.now() - t2}ms — tags: ${tags.join(', ')} | eventDate: ${eventDate?.toISOString() ?? 'null'}`);

      // --- Step F: save results, increment quota, queue track.completed ---
      // The status transition, the freeTracksUsed increment and the outbox message
      // commit together, so a crash can't leave one without the others.
      // The WHERE status != COMPLETED guard makes the whole block idempotent:
      //   - first completion  → UPDATE matches, all three committed
      //   - retry/concurrent  → UPDATE matches 0 rows, all three skipped
      const encryptedFullText = this.encryption.encrypt(fullText);
      const encryptedSummaries = this.encryption.encryptJson(summaries);

      const isFirstCompletion = await this.trackRepo.manager.transaction(async (tx) => {
        const rows: Array<{ userId: string }> = await tx.query(
          `UPDATE audio_tracks
           SET summaries = $1, tags = $2, "fullText" = $3,
               "searchVector" = to_tsvector('simple', $4),
               "eventDate" = $5,
               "tagsProcessed" = TRUE,
               status = $6
           WHERE id = $7 AND status != $6
           RETURNING "userId"`,
          [encryptedSummaries, tags, encryptedFullText, fullText, eventDate, AudioTrackStatus.COMPLETED, trackId],
        );
        if (rows.length === 0) return false;

        await tx.query(
          `UPDATE users SET "freeTracksUsed" = "freeTracksUsed" + 1 WHERE id = $1`,
          [rows[0].userId],
        );
        // Billing and the user notification commit with the status change:
        // TrackCompletedHandlers run them after the commit, with retries.
        await this.outbox.add<TrackCompletedPayload>(tx, {
          topic: TRACK_COMPLETED_TOPIC,
          key: trackId,
          payload: { trackId },
        });
        return true;
      });

      this.logger.log(`[${trackId}] F: saved summaries + tags + full-text index, status=COMPLETED (firstCompletion=${isFirstCompletion})`);

      if (isFirstCompletion) {
        this.outbox.notify(); // deliver now instead of at the relay's next poll
      } else {
        this.logger.warn(`[${trackId}] F: track was already COMPLETED — nothing written`);
      }
    } catch (error) {
      this.logger.error(`[${trackId}] failed on attempt ${job.attemptsMade + 1}: ${(error as Error).message}`);
      throw error;
    }
  }

  @OnQueueFailed()
  async handleFailed(job: Job, error: Error): Promise<void> {
    if (job.name !== 'process-audio-track') return;
    const { trackId } = job.data as AudioProcessingJob;
    this.logger.error(`Track ${trackId} permanently failed after ${job.attemptsMade} attempts: ${error.message}`);
    await this.trackRepo.update(trackId, { status: AudioTrackStatus.FAILED });
  }

  private async embedAndStoreChunks(trackId: string, userId: string, fullText: string): Promise<void> {
    const textChunks = chunkTextBySentence(fullText, 800);

    const inserts = textChunks.length > 0
      ? await (async () => {
          const vectors = await this.embedding.embed(textChunks);
          const now = new Date();
          return textChunks.map((text, index) => ({
            trackId,
            userId,
            text,
            embedding: vectors[index],
            dayOfWeek: dayOfWeekOf(now),
            createdAt: now,
          }));
        })()
      : [];

    // Always call replaceChunks — even with empty inserts — so stale chunks
    // from a previous attempt are deleted when STT/embedding returns nothing.
    await this.chunkRepo.replaceChunks(trackId, inserts);
  }
}
