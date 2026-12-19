import {
  AUDIO_TRACK_WRITER_PORT,
  type AudioSourceChannel,
  type AudioTrackWriterPort,
} from '../../../../../../src/audio-ingest/application/ports/outbound/audio-track-writer.port.ts';
import { AudioIngestModule } from '../../../../../../src/audio-ingest/audio-ingest.module.ts';
import { TypeOrmAudioTrackWriterAdapter } from '../../../../../../src/audio-ingest/adapters/outbound/persistence/typeorm-audio-track-writer.adapter.ts';
import { providerFor } from '../../../../../support/module-providers.ts';

describe('AUDIO_TRACK_WRITER_PORT', () => {
  it('is bound to the TypeORM adapter, which implements the port', () => {
    expect(providerFor(AudioIngestModule, AUDIO_TRACK_WRITER_PORT).useClass).toBe(TypeOrmAudioTrackWriterAdapter);
    const port: AudioTrackWriterPort = {} as TypeOrmAudioTrackWriterAdapter; // tsc checks the adapter matches
    expect(port).toBeDefined();
  });

  it('accepts exactly the upload channels', () => {
    const channels: AudioSourceChannel[] = ['iot-device', 'wear-os', 'telegram'];
    // @ts-expect-error live channels are not upload channels
    const live: AudioSourceChannel = 'web-live';
    expect([...channels, live]).toHaveLength(4);
  });
});
