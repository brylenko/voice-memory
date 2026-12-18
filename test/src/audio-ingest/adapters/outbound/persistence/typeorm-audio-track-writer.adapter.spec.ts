import { AudioTrackStatus } from '../../../../../../src/audio-track/audio-track.entity.ts';
import { TypeOrmAudioTrackWriterAdapter } from '../../../../../../src/audio-ingest/adapters/outbound/persistence/typeorm-audio-track-writer.adapter.ts';

function setup() {
  const repo = {
    create: jest.fn((x) => x),
    save: jest.fn(async (x) => ({ id: 't1', ...x })),
    findOneBy: jest.fn().mockResolvedValue(null),
  };
  return { repo, adapter: new TypeOrmAudioTrackWriterAdapter(repo as never) };
}

describe('TypeOrmAudioTrackWriterAdapter', () => {
  it('saves a new INITIALIZED track; the storage key becomes fileUrl', async () => {
    const { repo, adapter } = setup();

    const track = await adapter.createInitialized({
      userId: 'u1', channel: 'telegram', duration: 42, storageKey: 'k1', telegramChatId: '7', telegramMessageId: 9,
    } as never);

    expect(track).toEqual({
      id: 't1', userId: 'u1', channel: 'telegram', duration: 42, fileUrl: 'k1',
      status: AudioTrackStatus.INITIALIZED, telegramChatId: '7', telegramMessageId: 9,
    });
    expect(repo.save).toHaveBeenCalledTimes(1);
  });

  it('stores null Telegram ids for other channels', async () => {
    const { repo, adapter } = setup();

    await adapter.createInitialized({ userId: 'u1', channel: 'web', duration: 1, storageKey: 'k' } as never);

    expect(repo.create.mock.calls[0][0]).toMatchObject({ telegramChatId: null, telegramMessageId: null });
  });

  it('finds a track by id', async () => {
    const { repo, adapter } = setup();

    await expect(adapter.findById('t9')).resolves.toBeNull();
    expect(repo.findOneBy).toHaveBeenCalledWith({ id: 't9' });
  });
});
