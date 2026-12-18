import { REQUEST_UPLOAD_USE_CASE, type RequestUploadUseCase } from '../../../../../../src/audio-ingest/application/ports/inbound/request-upload.use-case.ts';
import { AudioIngestModule } from '../../../../../../src/audio-ingest/audio-ingest.module.ts';
import { RequestUploadService } from '../../../../../../src/audio-ingest/application/request-upload.service.ts';
import { providerFor } from '../../../../../support/module-providers.ts';

describe('REQUEST_UPLOAD_USE_CASE', () => {
  it('is bound to RequestUploadService, which implements the use case', () => {
    expect(providerFor(AudioIngestModule, REQUEST_UPLOAD_USE_CASE).useClass).toBe(RequestUploadService);
    const useCase: RequestUploadUseCase = {} as RequestUploadService; // tsc checks the service matches
    expect(useCase).toBeDefined();
  });
});
