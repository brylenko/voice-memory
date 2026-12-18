import type { Job, Queue } from 'bull';
import type { EntityManager, Repository } from 'typeorm';
import type { Outbox } from '@nestjs/outbox';
import { AudioProcessorProcessor } from './audio-processor.processor.js';
import type { AudioTrackEntity } from '../audio-track/audio-track.entity.js';
import type { UserEntity } from '../user/user.entity.js';
import type { AudioChunkRepository } from '../audio-chunk/audio-chunk.repository.js';
import type { AudioRetrievalPort } from './ports/audio-retrieval.port.js';
import type { TranscriptionPort } from '../ai/ports/transcription.port.js';
import type { EmbeddingPort } from '../ai/ports/embedding.port.js';
import type { SummarizationPort } from '../ai/ports/summarization.port.js';
import type { EncryptionService } from '../common/services/encryption.service.js';
import type { AudioProcessingJob } from './audio-processing-job.interface.js';
import { TRACK_COMPLETED_TOPIC } from './track-completed.handlers.js';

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
    {} as Repository<UserEntity>,
    { replaceChunks: jest.fn().mockResolvedValue(undefined) } as unknown as AudioChunkRepository,
    {} as Queue,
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
