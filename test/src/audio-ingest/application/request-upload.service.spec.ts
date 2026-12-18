import { InsufficientBalanceError } from '../../../../src/audio-ingest/application/errors.ts';
import { RequestUploadService } from '../../../../src/audio-ingest/application/request-upload.service.ts';

function setup(remainingMinutes: number) {
  const balance = { getRemainingMinutes: jest.fn().mockResolvedValue(remainingMinutes) };
  const storage = {
    createUploadUrl: jest.fn().mockResolvedValue({ storageKey: 'audio/u1/k.ogg', uploadUrl: 'https://put', expiresInSeconds: 900 }),
  };
  const writer = { createInitialized: jest.fn().mockResolvedValue({ id: 't1' }) };
  return { storage, writer, service: new RequestUploadService(balance as never, storage as never, writer as never) };
}

const command = { userId: 'u1', channel: 'web', durationSeconds: 61, suggestedFileName: 'memo.ogg' } as never;

describe('RequestUploadService', () => {
  it('presigns an upload and records the track', async () => {
    const { storage, writer, service } = setup(2);

    await expect(service.execute(command)).resolves.toEqual({ trackId: 't1', uploadUrl: 'https://put', expiresInSeconds: 900 });
    expect(storage.createUploadUrl).toHaveBeenCalledWith('memo.ogg', 'u1');
    expect(writer.createInitialized).toHaveBeenCalledWith({ userId: 'u1', channel: 'web', storageKey: 'audio/u1/k.ogg', duration: 61 });
  });

  it('refuses when the balance is below the rounded-up minutes, before touching storage', async () => {
    const { storage, writer, service } = setup(1);

    const err = await service.execute(command).catch((e) => e);
    expect(err).toBeInstanceOf(InsufficientBalanceError);
    expect(err).toMatchObject({ requiredMinutes: 2, remainingMinutes: 1 });
    expect(storage.createUploadUrl).not.toHaveBeenCalled();
    expect(writer.createInitialized).not.toHaveBeenCalled();
  });
});
