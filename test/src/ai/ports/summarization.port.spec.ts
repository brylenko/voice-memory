import { SUMMARIZATION_PORT, SummaryTemplate, type SummarizationPort } from '../../../../src/ai/ports/summarization.port.ts';
import { RecordingType } from '../../../../src/ai/ports/intent-classifier.port.ts';
import { AiModule } from '../../../../src/ai/ai.module.ts';
import { OpenAiSummarizationAdapter } from '../../../../src/ai/adapters/openai-summarization.adapter.ts';
import { providerFor } from '../../../support/module-providers.ts';

describe('summarization port', () => {
  it('has a template for every recording type the classifier detects', () => {
    // The processor falls back to "meeting" for an unknown template, silently.
    expect(Object.values(SummaryTemplate)).toEqual(expect.arrayContaining(Object.values(RecordingType)));
  });

  it('is bound to the OpenAI adapter', () => {
    expect(providerFor(AiModule, SUMMARIZATION_PORT).useClass).toBe(OpenAiSummarizationAdapter);
    const port: SummarizationPort = {} as OpenAiSummarizationAdapter; // tsc checks the adapter matches
    expect(port).toBeDefined();
  });
});
