import { MusicMetadataAdapter } from '../../../../../../src/audio-ingest/adapters/outbound/metadata/music-metadata.adapter.ts';

/** A silent PCM WAV of `seconds` length: 8 kHz, mono, 8-bit. */
function wav(seconds: number): Buffer {
  const rate = 8000;
  const data = Buffer.alloc(rate * seconds, 128);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate, 28); // byte rate
  header.writeUInt16LE(1, 32); // block align
  header.writeUInt16LE(8, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

describe('MusicMetadataAdapter', () => {
  it('reads the duration in whole seconds', async () => {
    await expect(new MusicMetadataAdapter().getDurationSeconds({ buffer: wav(3) } as never)).resolves.toBe(3);
  });
});
