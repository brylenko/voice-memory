import type { Job } from 'bull';
import type { EntityManager, Repository } from 'typeorm';
import type { Outbox } from '@nestjs/outbox';
import { AudioProcessorProcessor } from '../../../src/queue/audio-processor.processor.ts';
import type { AudioTrackEntity } from '../../../src/audio-track/audio-track.entity.ts';
import type { AudioChunkRepository } from '../../../src/audio-chunk/audio-chunk.repository.ts';
import type { AudioRetrievalPort } from '../../../src/queue/ports/audio-retrieval.port.ts';
import type { TranscriptionPort } from '../../../src/ai/ports/transcription.port.ts';
import type { EmbeddingPort } from '../../../src/ai/ports/embedding.port.ts';
import type { SummarizationPort } from '../../../src/ai/ports/summarization.port.ts';
import type { EncryptionService } from '../../../src/common/services/encryption.service.ts';
import type { AudioProcessingJob } from '../../../src/queue/audio-processing-job.interface.ts';
import { TRACK_COMPLETED_TOPIC } from '../../../src/queue/track-completed.event.ts';

const TRACK_ID = 'track-1';

/** `completedNow`: whether the UPDATE ... WHERE status != COMPLETED matches (first completion). */
function makeProcessor(opts: { completedNow: boolean }) {
  const tx = {
    query: jest.fn(async (sql: string) =>
      sql.includes('UPDATE audio_tracks') ? (opts.completedNow ? [{ userId: 'user-1' }] : []) : []),
  };
  const trackRepo = {
    update: jest.fn().mockResolvedValue(undefined),
    findOneByOrFail: jest.fn().mockResolvedValue({ id: TRACK_ID, createdAt: new Date(), duration: 60 }),
    manager: { transaction: jest.fn((work: (tx: unknown) => Promise<unknown>) => work(tx)) },
  };
  const outbox = { add: jest.fn().mockResolvedValue(undefined), notify: jest.fn() };

  const processor = new AudioProcessorProcessor(
    trackRepo as unknown as Repository<AudioTrackEntity>,
    { replaceChunks: jest.fn().mockResolvedValue(undefined) } as unknown as AudioChunkRepository,
    { getBuffer: jest.fn().mockResolvedValue(Buffer.from('audio')) } as unknown as AudioRetrievalPort,
    { transcribe: jest.fn().mockResolvedValue('hello world') } as unknown as TranscriptionPort,
    { embed: jest.fn().mockResolvedValue([[0.1]]) } as unknown as EmbeddingPort,
    {
      summarize: jest.fn().mockResolvedValue({ summaries: {}, tags: ['call'], eventDate: null }),
    } as unknown as SummarizationPort,
    { encrypt: (s: string) => s, encryptJson: () => 'enc' } as unknown as EncryptionService,
    outbox as unknown as Outbox<EntityManager>,
  );
  const job = { data: { trackId: TRACK_ID, storageKey: 'u/a.ogg', userId: 'user-1' }, attemptsMade: 0 } as Job<AudioProcessingJob>;
  return { processor, job, tx, outbox };
}

describe('AudioProcessorProcessor step F', () => {
  it('writes track.completed in the transaction that marks the track COMPLETED, then wakes the relay', async () => {
    const { processor, job, tx, outbox } = makeProcessor({ completedNow: true });

    await processor.handleProcessAudioTrack(job);

    expect(outbox.add).toHaveBeenCalledWith(tx, {
      topic: TRACK_COMPLETED_TOPIC,
      key: TRACK_ID,
      payload: { trackId: TRACK_ID },
    });
    expect(outbox.notify).toHaveBeenCalled();
  });

  it('writes nothing when the track was already COMPLETED (retry or concurrent run)', async () => {
    const { processor, job, outbox } = makeProcessor({ completedNow: false });

    await processor.handleProcessAudioTrack(job);

    expect(outbox.add).not.toHaveBeenCalled();
    expect(outbox.notify).not.toHaveBeenCalled();
  });

  it('fails the job, with nothing published, when the outbox write fails', async () => {
    const { processor, job, outbox } = makeProcessor({ completedNow: true });
    outbox.add.mockRejectedValueOnce(new Error('db gone'));

    await expect(processor.handleProcessAudioTrack(job)).rejects.toThrow('db gone');
    expect(outbox.notify).not.toHaveBeenCalled();
  });
});
