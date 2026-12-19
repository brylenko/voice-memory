import { InternalServerErrorException } from '@nestjs/common';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { S3RetrievalAdapter } from '../../../../src/queue/adapters/s3-retrieval.adapter.ts';

async function* body(...parts: Uint8Array[]) { yield* parts; }

function setup(bucket: string | undefined) {
  const send = jest.fn().mockResolvedValue({ Body: body(Buffer.from('ab'), new Uint8Array([99])) });
  const config = { get: jest.fn().mockReturnValue(bucket) };
  return { send, adapter: new S3RetrievalAdapter({ send } as never, config as never) };
}

describe('S3RetrievalAdapter', () => {
  it('downloads the object and joins its chunks', async () => {
    const { send, adapter } = setup('voice-bucket');

    await expect(adapter.getBuffer('audio/u1/t1.ogg')).resolves.toEqual(Buffer.from('abc'));

    const cmd = send.mock.calls[0][0];
    expect(cmd).toBeInstanceOf(GetObjectCommand);
    expect(cmd.input).toEqual({ Bucket: 'voice-bucket', Key: 'audio/u1/t1.ogg' });
  });

  it('fails before calling S3 when no bucket is configured', async () => {
    const { send, adapter } = setup(undefined);

    await expect(adapter.getBuffer('k')).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(send).not.toHaveBeenCalled();
  });
});
