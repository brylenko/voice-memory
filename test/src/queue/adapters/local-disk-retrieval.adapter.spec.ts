import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { LocalDiskRetrievalAdapter } from '../../../../src/queue/adapters/local-disk-retrieval.adapter.ts';

describe('LocalDiskRetrievalAdapter', () => {
  let dir: string;
  beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'retrieval-')); });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('reads the file the storage key points at', async () => {
    const path = join(dir, 'a.ogg');
    await writeFile(path, Buffer.from('audio'));

    await expect(new LocalDiskRetrievalAdapter().getBuffer(path)).resolves.toEqual(Buffer.from('audio'));
  });

  it('fails when the file is gone', async () => {
    await expect(new LocalDiskRetrievalAdapter().getBuffer(join(dir, 'missing.ogg'))).rejects.toThrow(/ENOENT/);
  });
});
