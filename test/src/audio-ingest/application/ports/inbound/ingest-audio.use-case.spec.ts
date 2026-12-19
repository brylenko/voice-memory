import { INGEST_AUDIO_USE_CASE, type IngestAudioUseCase } from '../../../../../../src/audio-ingest/application/ports/inbound/ingest-audio.use-case.ts';
import { AudioIngestModule } from '../../../../../../src/audio-ingest/audio-ingest.module.ts';
import { IngestAudioService } from '../../../../../../src/audio-ingest/application/ingest-audio.service.ts';
import { providerFor } from '../../../../../support/module-providers.ts';

describe('INGEST_AUDIO_USE_CASE', () => {
  it('is bound to IngestAudioService, which implements the use case', () => {
    expect(providerFor(AudioIngestModule, INGEST_AUDIO_USE_CASE).useClass).toBe(IngestAudioService);
    const useCase: IngestAudioUseCase = {} as IngestAudioService; // tsc checks the service matches
    expect(useCase).toBeDefined();
  });
});
