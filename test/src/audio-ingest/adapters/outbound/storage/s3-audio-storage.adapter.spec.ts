import { InternalServerErrorException } from '@nestjs/common';
import { HeadObjectCommand, NotFound, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { S3AudioStorageAdapter } from '../../../../../../src/audio-ingest/adapters/outbound/storage/s3-audio-storage.adapter.ts';

/** A real client (presigning is local, no network) with `send` stubbed. */
function setup(config: Record<string, unknown> = { 's3.bucket': 'voice' }) {
  const s3 = new S3Client({ region: 'eu-central-1', credentials: { accessKeyId: 'AK', secretAccessKey: 'SK' } });
  const send = jest.spyOn(s3, 'send').mockResolvedValue({} as never);
  const adapter = new S3AudioStorageAdapter(s3, { get: (k: string) => config[k] } as never);
  return { send, adapter };
}

describe('S3AudioStorageAdapter', () => {
  it('uploads under recordings/<user>/ with the content type of the extension', async () => {
    const { send, adapter } = setup({ 's3.bucket': 'voice', 's3.presignedUrlTtlSeconds': 60 });

    const res = await adapter.save({ buffer: Buffer.from('a'), suggestedName: 'Memo.OGA', userId: 'u1' } as never);

    const put = send.mock.calls[0][0] as PutObjectCommand;
    expect(put).toBeInstanceOf(PutObjectCommand);
    expect(put.input).toMatchObject({ Bucket: 'voice', ContentType: 'audio/ogg' });
    expect(put.input.Key).toMatch(/^recordings\/u1\/[0-9a-f-]{36}\.oga$/);
    expect(res.storageKey).toBe(put.input.Key);
    expect(res.publicUrl).toContain('X-Amz-Expires=60');
  });

  it('stores unknown extensions as octet-stream and a missing one as .bin', async () => {
    const { send, adapter } = setup();

    await adapter.save({ buffer: Buffer.from('a'), suggestedName: 'noext', userId: 'u1' } as never);

    const put = (send.mock.calls[0][0] as PutObjectCommand).input;
    expect(put.Key).toMatch(/\.bin$/);
    expect(put.ContentType).toBe('application/octet-stream');
  });

  it('presigns an upload URL for 15 minutes by default', async () => {
    const { send, adapter } = setup();

    const res = await adapter.createUploadUrl('a.m4a', 'u1');

    expect(res.storageKey).toMatch(/^recordings\/u1\/.+\.m4a$/);
    expect(res.expiresInSeconds).toBe(900);
    expect(res.uploadUrl).toContain('X-Amz-Expires=900');
    expect(res.publicUrl).toContain('X-Amz-Expires=86400');
    expect(send).not.toHaveBeenCalled();
  });

  it('reports whether an object exists', async () => {
    const { send, adapter } = setup();
    await expect(adapter.exists('k')).resolves.toBe(true);
    expect((send.mock.calls[0][0] as HeadObjectCommand).input).toEqual({ Bucket: 'voice', Key: 'k' });

    send.mockRejectedValueOnce(new NotFound({ message: 'nope', $metadata: {} }) as never);
    await expect(adapter.exists('k')).resolves.toBe(false);

    send.mockRejectedValueOnce(new Error('AccessDenied') as never);
    await expect(adapter.exists('k')).rejects.toThrow('AccessDenied');
  });

  it('refuses every operation without a bucket', async () => {
    const { send, adapter } = setup({});

    await expect(adapter.save({ buffer: Buffer.from('a'), suggestedName: 'a.ogg', userId: 'u' } as never)).rejects.toBeInstanceOf(InternalServerErrorException);
    await expect(adapter.exists('k')).rejects.toBeInstanceOf(InternalServerErrorException);
    await expect(adapter.createUploadUrl('a.ogg', 'u')).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(send).not.toHaveBeenCalled();
  });
});
