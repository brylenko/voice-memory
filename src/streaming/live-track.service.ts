import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, Repository } from 'typeorm';
import { Outbox } from '@nestjs/outbox';
import { EMBEDDING_PORT, type EmbeddingPort } from '../ai/ports/embedding.port.ts';
import { SUMMARIZATION_PORT, type SummarizationPort, SummaryTemplate } from '../ai/ports/summarization.port.ts';
import { AudioTrackEntity, AudioTrackStatus } from '../audio-track/audio-track.entity.ts';
import { AudioChunkRepository } from '../audio-chunk/audio-chunk.repository.ts';
import { chunkTextBySentence, dayOfWeekOf } from '../common/services/text-chunker.util.ts';
import { EncryptionService } from '../common/services/encryption.service.ts';
import { TRACK_COMPLETED_TOPIC, type TrackCompletedPayload } from '../queue/track-completed.event.ts';

/**
 * Persistence lifecycle of a track whose transcript is produced live over a
 * WebSocket (no audio file): create → periodic partial saves → finalize
 * (tags, full-text index, embeddings, quota, billing via track.completed) or markFailed.
 *
 * Extracted from StreamingGateway so the assistant gateway can store its
 * conversations into the same searchable memory without duplicating logic.
 */
@Injectable()
export class LiveTrackService {
  private readonly logger = new Logger(LiveTrackService.name);

  constructor(
    @Inject(EMBEDDING_PORT) private readonly embedding: EmbeddingPort,
    @Inject(SUMMARIZATION_PORT) private readonly summarization: SummarizationPort,
    @InjectRepository(AudioTrackEntity) private readonly trackRepo: Repository<AudioTrackEntity>,
    private readonly chunkRepo: AudioChunkRepository,
    private readonly encryption: EncryptionService,
    private readonly outbox: Outbox<EntityManager>,
  ) {}

  async start(userId: string, channel: string): Promise<string> {
    const track = await this.trackRepo.save(
      this.trackRepo.create({
        userId,
        channel,
        duration: 0,
        fileUrl: '',
        status: AudioTrackStatus.PROCESSING,
        fullText: '',
      }),
    );
    return track.id;
  }

  async savePartial(trackId: string, text: string): Promise<void> {
    await this.trackRepo.manager.query(
      `UPDATE audio_tracks SET "fullText" = $1 WHERE id = $2`,
      [this.encryption.encrypt(text), trackId],
    );
  }

  async markFailed(trackId: string, partialText: string): Promise<void> {
    await this.trackRepo.update(trackId, {
      ...(partialText.trim() ? { fullText: this.encryption.encrypt(partialText) } : {}),
      status: AudioTrackStatus.FAILED,
    });
  }

  /**
   * Final save: chunks, then tags, search vector, duration, status=COMPLETED and
   * track.completed (billing) in one transaction. Chunks go first so an embedding
   * failure leaves the track unfinished instead of COMPLETED and unsearchable. Idempotent.
   */
  async finalize(trackId: string, userId: string, fullText: string): Promise<void> {
    if (!fullText.trim()) {
      // Nothing was said: close it out, and mark tags as processed so BackfillTasksCron
      // doesn't spend an LLM call summarizing an empty transcript.
      await this.trackRepo.update(trackId, { status: AudioTrackStatus.COMPLETED, tagsProcessed: true });
      return;
    }
    const track = await this.trackRepo.findOneByOrFail({ id: trackId });
    if (track.status === AudioTrackStatus.COMPLETED) {
      this.logger.warn(`[${trackId}] finalize: track already COMPLETED — skipping`);
      return;
    }
    // The session runs from start() to now; there is no audio file to measure.
    const duration = Math.max(0, Math.round((Date.now() - track.createdAt.getTime()) / 1000));

    const { tags, eventDate } = await this.summarization.summarize(fullText, SummaryTemplate.Custom, track.createdAt);
    const textChunks = chunkTextBySentence(fullText, 800);

    if (textChunks.length > 0) {
      const vectors = await this.embedding.embed(textChunks);
      const now = new Date();
      await this.chunkRepo.replaceChunks(
        trackId,
        textChunks.map((text, i) => ({
          trackId,
          userId,
          text,
          embedding: vectors[i],
          dayOfWeek: dayOfWeekOf(now),
          createdAt: now,
        })),
      );
    }

    // Atomic: status transition + quota increment + track.completed in one transaction.
    // WHERE status != COMPLETED makes this idempotent under retry/concurrent finalize.
    const isFirstCompletion = await this.trackRepo.manager.transaction(async (tx) => {
      const rows: Array<{ userId: string }> = await tx.query(
        `UPDATE audio_tracks
         SET "fullText" = $1, "searchVector" = to_tsvector('simple', $2),
             tags = $3, "eventDate" = $4, "tagsProcessed" = TRUE, status = $5, duration = $7
         WHERE id = $6 AND status != $5
         RETURNING "userId"`,
        [this.encryption.encrypt(fullText), fullText, tags, eventDate, AudioTrackStatus.COMPLETED, trackId, duration],
      );
      if (rows.length === 0) return false;
      await tx.query(
        `UPDATE users SET "freeTracksUsed" = "freeTracksUsed" + 1 WHERE id = $1`,
        [rows[0].userId],
      );
      await this.outbox.add<TrackCompletedPayload>(tx, {
        topic: TRACK_COMPLETED_TOPIC,
        key: trackId,
        payload: { trackId },
      });
      return true;
    });

    if (!isFirstCompletion) {
      this.logger.warn(`[${trackId}] finalize: track was completed concurrently — nothing written`);
      return;
    }
    this.outbox.notify(); // deliver now instead of at the relay's next poll

    this.logger.log(`[${trackId}] finalized live transcript (${fullText.length} chars, ${textChunks.length} chunks, tags: ${tags.join(', ')})`);
  }
}
