import type { EntityManager } from 'typeorm';
import type { Outbox } from '@nestjs/outbox';
import { AudioTrackStatus } from '../../../src/audio-track/audio-track.entity.ts';
import { LiveTrackService } from '../../../src/streaming/live-track.service.ts';
import { TRACK_COMPLETED_TOPIC } from '../../../src/queue/track-completed.event.ts';

const STARTED_AT = new Date('2026-12-18T10:00:00Z');
const ENDED_AT = new Date('2026-12-18T10:02:05Z'); // 125 s later

function makeService(opts: { status?: AudioTrackStatus; completedNow?: boolean } = {}) {
  const tx = { query: jest.fn() };
  tx.query
    .mockResolvedValueOnce(opts.completedNow === false ? [] : [{ userId: 'u1' }]) // UPDATE audio_tracks
    .mockResolvedValue(undefined); // UPDATE users
  const trackRepo = {
    update: jest.fn().mockResolvedValue(undefined),
    findOneByOrFail: jest.fn().mockResolvedValue({
      id: 't1', createdAt: STARTED_AT, status: opts.status ?? AudioTrackStatus.PROCESSING,
    }),
    manager: { transaction: jest.fn((work: (t: unknown) => Promise<unknown>) => work(tx)) },
  };
  const summarization = { summarize: jest.fn().mockResolvedValue({ tags: ['call'], eventDate: null }) };
  const embedding = { embed: jest.fn().mockResolvedValue([[0.1]]) };
  const chunkRepo = { replaceChunks: jest.fn().mockResolvedValue(undefined) };
  const encryption = { encrypt: jest.fn((s: string) => `enc:${s}`) };
  const outbox = { add: jest.fn().mockResolvedValue(undefined), notify: jest.fn() };
  const svc = new LiveTrackService(
    embedding as never, summarization as never, trackRepo as never, chunkRepo as never, encryption as never,
    outbox as unknown as Outbox<EntityManager>,
  );
  return { svc, tx, trackRepo, summarization, embedding, chunkRepo, outbox };
}

describe('LiveTrackService.finalize', () => {
  beforeEach(() => jest.useFakeTimers({ now: ENDED_AT }));
  afterEach(() => jest.useRealTimers());

  it('closes an empty session without any AI call and marks tags as processed', async () => {
    const { svc, trackRepo, summarization, embedding, outbox } = makeService();

    await svc.finalize('t1', 'u1', '   ');

    expect(trackRepo.update).toHaveBeenCalledWith('t1', { status: AudioTrackStatus.COMPLETED, tagsProcessed: true });
    expect(summarization.summarize).not.toHaveBeenCalled();
    expect(embedding.embed).not.toHaveBeenCalled();
    expect(outbox.add).not.toHaveBeenCalled();
  });

  it('stores the chunks, then completes the track with its duration and writes track.completed in the same transaction', async () => {
    const { svc, tx, chunkRepo, outbox } = makeService();

    await svc.finalize('t1', 'u1', 'Hello there.');

    expect(chunkRepo.replaceChunks).toHaveBeenCalledWith('t1', [expect.objectContaining({ text: 'Hello there.', userId: 'u1' })]);
    const [sql, params] = tx.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('duration =');
    expect(params).toContain(125);
    expect(outbox.add).toHaveBeenCalledWith(tx, { topic: TRACK_COMPLETED_TOPIC, key: 't1', payload: { trackId: 't1' } });
    expect(outbox.notify).toHaveBeenCalled();
    expect(chunkRepo.replaceChunks.mock.invocationCallOrder[0])
      .toBeLessThan(tx.query.mock.invocationCallOrder[0]);
  });

  it('leaves the track not COMPLETED and bills nothing when embedding fails', async () => {
    const { svc, embedding, trackRepo, outbox } = makeService();
    embedding.embed.mockRejectedValueOnce(new Error('openai down'));

    await expect(svc.finalize('t1', 'u1', 'Hello there.')).rejects.toThrow('openai down');

    expect(trackRepo.manager.transaction).not.toHaveBeenCalled();
    expect(outbox.add).not.toHaveBeenCalled();
  });

  it('does nothing for a track that is already COMPLETED', async () => {
    const { svc, summarization, embedding, trackRepo, outbox } = makeService({ status: AudioTrackStatus.COMPLETED });

    await svc.finalize('t1', 'u1', 'Hello there.');

    expect(summarization.summarize).not.toHaveBeenCalled();
    expect(embedding.embed).not.toHaveBeenCalled();
    expect(trackRepo.manager.transaction).not.toHaveBeenCalled();
    expect(outbox.add).not.toHaveBeenCalled();
  });

  it('writes no track.completed when a concurrent finalize completed the track first', async () => {
    const { svc, outbox } = makeService({ completedNow: false });

    await svc.finalize('t1', 'u1', 'Hello there.');

    expect(outbox.add).not.toHaveBeenCalled();
    expect(outbox.notify).not.toHaveBeenCalled();
  });
});

