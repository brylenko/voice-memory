// Imported, not the global from jest.setup.js: @types/jest lacks unstable_mockModule.
import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';

// ESM: jest.mock isn't hoisted above imports, so mock first, then import the
// modules that must see the mock.
jest.unstable_mockModule('fs/promises', () => ({
  ...(jest.requireActual('fs/promises') as object),
  access: jest.fn(),
  mkdir: jest.fn<() => Promise<undefined>>().mockResolvedValue(undefined),
  writeFile: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
}));
const { access } = await import('fs/promises');
const { LocalDiskStorageAdapter } = await import('../../../../../../src/audio-ingest/adapters/outbound/storage/local-disk-storage.adapter.ts');

const accessMock = access as jest.MockedFunction<typeof access>;

function makeAdapter() {
  const config = { get: jest.fn().mockReturnValue('./uploads') } as unknown as ConfigService;
  return new LocalDiskStorageAdapter(config);
}

describe('LocalDiskStorageAdapter.exists()', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns true when file exists', async () => {
    accessMock.mockResolvedValueOnce(undefined);
    const adapter = makeAdapter();
    await expect(adapter.exists('/uploads/user/file.ogg')).resolves.toBe(true);
  });

  it('returns false when file does not exist (ENOENT)', async () => {
    const err = Object.assign(new Error('not found'), { code: 'ENOENT' });
    accessMock.mockRejectedValueOnce(err);
    const adapter = makeAdapter();
    await expect(adapter.exists('/uploads/user/missing.ogg')).resolves.toBe(false);
  });

  it('throws on permission error (EACCES) — does not swallow infrastructure errors', async () => {
    const err = Object.assign(new Error('permission denied'), { code: 'EACCES' });
    accessMock.mockRejectedValueOnce(err);
    const adapter = makeAdapter();
    await expect(adapter.exists('/uploads/user/file.ogg')).rejects.toThrow('permission denied');
  });
});
