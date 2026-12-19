// Imported, not the global from jest.setup.js: @types/jest lacks unstable_mockModule.
import { jest } from '@jest/globals';
import { AudioTrackStatus } from '../../../src/audio-track/audio-track.entity.ts';

const failed = [{ id: 't1', userId: 'u1', fileUrl: 'audio/u1/a.ogg' }];
const repo = {
  findBy: jest.fn<(where: unknown) => Promise<typeof failed>>().mockResolvedValue(failed),
  update: jest.fn<(id: string, v: unknown) => Promise<void>>().mockResolvedValue(undefined),
};
const dataSource = {
  initialize: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
  getRepository: () => repo,
  destroy: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
};
const queue = {
  add: jest.fn<(...a: unknown[]) => Promise<void>>().mockResolvedValue(undefined),
  close: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
};
const Queue = jest.fn(() => queue);
jest.unstable_mockModule('../../../src/data-source.ts', () => ({ dataSource }));
jest.unstable_mockModule('bull', () => ({ default: Queue }));

describe('retry-failed-tracks script', () => {
  it("resets the user's FAILED tracks and queues them again", async () => {
    process.argv.push('--userId=u1');
    jest.spyOn(console, 'log').mockImplementation(() => undefined);

    await import('../../../src/scripts/retry-failed-tracks.ts');
    await new Promise((r) => setImmediate(r));
    process.argv.pop();

    expect(repo.findBy).toHaveBeenCalledWith({ status: AudioTrackStatus.FAILED, userId: 'u1' });
    expect(Queue).toHaveBeenCalledWith('audio-processing', expect.anything());
    expect(repo.update).toHaveBeenCalledWith('t1', { status: AudioTrackStatus.INITIALIZED });
    expect(queue.add).toHaveBeenCalledWith(
      'process-audio-track',
      { trackId: 't1', storageKey: 'audio/u1/a.ogg', userId: 'u1' },
      expect.objectContaining({ attempts: 3 }),
    );
    expect(repo.update.mock.invocationCallOrder[0]).toBeLessThan(queue.add.mock.invocationCallOrder[0]);
    expect(queue.close).toHaveBeenCalled();
    expect(dataSource.destroy).toHaveBeenCalled();
  });
});
