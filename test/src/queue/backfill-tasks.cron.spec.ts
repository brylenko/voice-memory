/**
 * BackfillTasksCron: run() re-enqueues stale INITIALIZED tracks and fills missing tasks and tags;
 * reconcileAbandonedUploads() fails uploads whose file never reached storage.
 */
import { ConfigService } from '@nestjs/config';
import { BackfillTasksCron } from '../../../src/queue/backfill-tasks.cron.ts';
import { SummaryTemplate } from '../../../src/ai/ports/summarization.port.ts';
import { AudioTrackStatus } from '../../../src/audio-track/audio-track.entity.ts';

/** getMany results in the order run() queries: stale, abandoned, tasks, tags. */
function setup(results: { stale?: unknown[]; tasks?: unknown[]; tags?: unknown[] }, chatReply = '{"tasks":[{"text":" call Bob "},{"text":""}]}') {
  const queue = [results.stale ?? [], [], results.tasks ?? [], results.tags ?? []];
  const updates: Array<{ set: unknown; id: unknown }> = [];
  const repo = {
    createQueryBuilder: jest.fn(() => {
      const qb: Record<string, jest.Mock> = {};
      let set: unknown;
      for (const m of ['andWhere', 'limit', 'update']) qb[m] = jest.fn(() => qb);
      qb.where = jest.fn((_sql: string, params: { id?: string }) => { if (params?.id) updates.push({ set, id: params.id }); return qb; });
      qb.set = jest.fn((v) => { set = v; return qb; });
      qb.getMany = jest.fn(async () => queue.shift() ?? []);
      qb.execute = jest.fn().mockResolvedValue(undefined);
      return qb;
    }),
  };
  const chat = { complete: jest.fn().mockResolvedValue(chatReply) };
  const summarization = { summarize: jest.fn().mockResolvedValue({ tags: ['call'], eventDate: new Date('2026-12-20T09:00:00Z') }) };
  const encryption = { decryptTrack: jest.fn((t) => t), encryptJson: jest.fn((v) => `enc:${JSON.stringify(v)}`) };
  const processingQueue = { enqueue: jest.fn().mockResolvedValue(undefined) };
  const config = { get: jest.fn().mockReturnValue(undefined) };
  const cron = new BackfillTasksCron(
    repo as never, chat as never, summarization as never, encryption as never,
    processingQueue as never, {} as never, config as never,
  );
  return { cron, updates, chat, summarization, processingQueue };
}

describe('BackfillTasksCron.run', () => {
  it('re-enqueues tracks stuck in INITIALIZED, one failure not stopping the rest', async () => {
    const { cron, processingQueue } = setup({
      stale: [{ id: 't1', fileUrl: 'k1', userId: 'u1' }, { id: 't2', fileUrl: 'k2', userId: 'u2' }],
    });
    processingQueue.enqueue.mockRejectedValueOnce(new Error('redis down'));

    await cron.run();

    expect(processingQueue.enqueue).toHaveBeenCalledTimes(2);
    expect(processingQueue.enqueue).toHaveBeenLastCalledWith({ trackId: 't2', storageKey: 'k2', userId: 'u2' });
  });

  it('extracts tasks for completed tracks without them and writes the summaries back encrypted', async () => {
    const { cron, updates, chat } = setup({
      tasks: [
        { id: 'a', fullText: 'text a', summaries: { executive: 'E' } },
        { id: 'b', fullText: 'text b', summaries: { executive: 'E', tasks: [] } },
      ],
    });

    await cron.run();

    expect(chat.complete).toHaveBeenCalledTimes(1);
    expect(chat.complete.mock.calls[0][0][1].content).toBe('text a');
    expect(updates).toHaveLength(1);
    expect(updates[0].id).toBe('a');
    const written = JSON.parse((updates[0].set as { summaries: string }).summaries.slice("enc:".length));
    expect(written).toEqual({ executive: 'E', tasks: [{ id: expect.any(String), text: 'call Bob', done: false }] });
  });

  it('writes an empty task list when the model reply is not JSON', async () => {
    const { cron, updates } = setup({ tasks: [{ id: 'a', fullText: 't', summaries: {} }] }, 'nope');

    await cron.run();

    expect((updates[0].set as { summaries: string }).summaries).toBe('enc:{"tasks":[]}');
  });

  it('tags completed tracks that were never tagged', async () => {
    const createdAt = new Date('2026-12-18T08:00:00Z');
    const { cron, updates, summarization } = setup({ tags: [{ id: 'c', fullText: 'meet at 9', createdAt }] });

    await cron.run();

    expect(summarization.summarize).toHaveBeenCalledWith('meet at 9', SummaryTemplate.Custom, createdAt);
    expect(updates).toEqual([{ id: 'c', set: { tags: ['call'], eventDate: new Date('2026-12-20T09:00:00Z'), tagsProcessed: true } }]);
  });

  it('keeps going when one track fails', async () => {
    const { cron, updates, summarization } = setup({
      tags: [{ id: 'x', fullText: 'a', createdAt: new Date() }, { id: 'y', fullText: 'b', createdAt: new Date() }],
    });
    summarization.summarize.mockRejectedValueOnce(new Error('quota'));

    await cron.run();

    expect(updates.map((u) => u.id)).toEqual(['y']);
  });

  it('does nothing when there is nothing to backfill', async () => {
    const { cron, chat, summarization } = setup({});

    await cron.run();

    expect(chat.complete).not.toHaveBeenCalled();
    expect(summarization.summarize).not.toHaveBeenCalled();
  });
});

const THRESHOLD_MINUTES = 30;

function makeTrack(id: string, fileUrl = `recordings/${id}.ogg`) {
  return { id, fileUrl, status: AudioTrackStatus.INITIALIZED } as any;
}

function makeCron(opts: {
  candidates?: any[];
  storageExists?: boolean | Error;
  dbQueryResult?: unknown;
}) {
  const candidates = opts.candidates ?? [];
  const dbQuery = jest.fn().mockResolvedValue(opts.dbQueryResult ?? [null, 1]);

  const qbMock = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue(candidates),
  };

  const repo = {
    createQueryBuilder: jest.fn().mockReturnValue(qbMock),
    manager: { query: dbQuery },
  } as any;

  const storage = {
    exists: jest.fn().mockImplementation(() => {
      if (opts.storageExists instanceof Error) return Promise.reject(opts.storageExists);
      return Promise.resolve(opts.storageExists ?? true);
    }),
    save: jest.fn(),
    createUploadUrl: jest.fn(),
  };

  const config = {
    get: jest.fn((key: string) => key === 'staleUploadThresholdMinutes' ? THRESHOLD_MINUTES : undefined),
  } as unknown as ConfigService;

  const cron = new BackfillTasksCron(
    repo,
    { complete: jest.fn() } as any,
    { summarize: jest.fn() } as any,
    { decryptTrack: jest.fn((t: any) => t), encryptJson: jest.fn() } as any,
    { enqueue: jest.fn().mockResolvedValue(undefined) } as any,
    storage as any,
    config,
  );

  return { cron, repo, storage, dbQuery };
}

describe('BackfillTasksCron.reconcileAbandonedUploads', () => {
  it('marks track FAILED when S3 object is missing', async () => {
    const track = makeTrack('track-1');
    const { cron, storage, dbQuery } = makeCron({
      candidates: [track],
      storageExists: false,
    });

    await (cron as any).reconcileAbandonedUploads();

    expect(storage.exists).toHaveBeenCalledWith(track.fileUrl);
    expect(dbQuery).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE audio_tracks SET status'),
      [AudioTrackStatus.FAILED, track.id, AudioTrackStatus.INITIALIZED],
    );
  });

  it('leaves track INITIALIZED when S3 object exists', async () => {
    const track = makeTrack('track-2');
    const { cron, storage, dbQuery } = makeCron({
      candidates: [track],
      storageExists: true,
    });

    await (cron as any).reconcileAbandonedUploads();

    expect(storage.exists).toHaveBeenCalledWith(track.fileUrl);
    expect(dbQuery).not.toHaveBeenCalled();
  });

  it('does not check S3 when query returns no candidates', async () => {
    const { cron, storage } = makeCron({ candidates: [] });

    await (cron as any).reconcileAbandonedUploads();

    expect(storage.exists).not.toHaveBeenCalled();
  });

  it('does not mark FAILED on transient S3 error — resolves without throwing', async () => {
    const track = makeTrack('track-3');
    const { cron, storage, dbQuery } = makeCron({
      candidates: [track],
      storageExists: new Error('connection timeout'),
    });

    await expect((cron as any).reconcileAbandonedUploads()).resolves.toBeUndefined();

    expect(storage.exists).toHaveBeenCalled();
    expect(dbQuery).not.toHaveBeenCalled();
  });

  it('handles race: UPDATE WHERE status=INITIALIZED returns 0 rows, no error thrown', async () => {
    const track = makeTrack('track-4');
    const { cron, dbQuery } = makeCron({
      candidates: [track],
      storageExists: false,
      dbQueryResult: [null, 0], // concurrent status change → 0 affected rows
    });

    await expect((cron as any).reconcileAbandonedUploads()).resolves.toBeUndefined();

    // UPDATE must still be attempted with the conditional WHERE clause
    expect(dbQuery).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE audio_tracks SET status'),
      [AudioTrackStatus.FAILED, track.id, AudioTrackStatus.INITIALIZED],
    );
  });
});
