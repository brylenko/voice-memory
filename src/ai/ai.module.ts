import { Global, Module } from '@nestjs/common';
import { CommonModule } from '../common/common.module.js';
import { TRANSCRIPTION_PORT } from './ports/transcription.port.js';
import { EMBEDDING_PORT } from './ports/embedding.port.js';
import { CHAT_COMPLETION_PORT } from './ports/chat-completion.port.js';
import { SUMMARIZATION_PORT } from './ports/summarization.port.js';
import { INTENT_CLASSIFIER_PORT } from './ports/intent-classifier.port.js';
import { STREAMING_TRANSCRIPTION_PORT } from './ports/streaming-transcription.port.js';
import { OpenAiTranscriptionAdapter } from './adapters/openai-transcription.adapter.js';
import { OpenAiEmbeddingAdapter } from './adapters/openai-embedding.adapter.js';
import { OpenAiChatCompletionAdapter } from './adapters/openai-chat-completion.adapter.js';
import { OpenAiSummarizationAdapter } from './adapters/openai-summarization.adapter.js';
import { OpenAiIntentClassifierAdapter } from './adapters/openai-intent-classifier.adapter.js';
import { OpenAiStreamingTranscriptionAdapter } from './adapters/openai-streaming-transcription.adapter.js';
import { UTTERANCE_TRANSCRIPTION_PORT } from './ports/utterance-transcription.port.js';
import { CHAT_STREAM_PORT } from './ports/chat-stream.port.js';
import { OpenAiUtteranceTranscriptionAdapter } from './adapters/openai-utterance-transcription.adapter.js';
import { OpenAiChatStreamAdapter } from './adapters/openai-chat-stream.adapter.js';
import { AiAvailabilityService } from './ai-availability.js';
import { OpenAiQuotaProbe } from './adapters/openai-quota-probe.js';
import { OpenAiWebSearchChatStreamAdapter } from './adapters/openai-web-search-chat-stream.adapter.js';
import { ConfigService } from '@nestjs/config';
import { SPEECH_SYNTHESIS_PORT } from './ports/speech-synthesis.port.js';
import { OpenAiSpeechSynthesisAdapter } from './adapters/openai-speech-synthesis.adapter.js';
import { OpenAiService } from '../common/services/openai.service.js';

@Global()
@Module({
  imports: [CommonModule],
  providers: [
    { provide: TRANSCRIPTION_PORT, useClass: OpenAiTranscriptionAdapter },
    { provide: EMBEDDING_PORT, useClass: OpenAiEmbeddingAdapter },
    { provide: CHAT_COMPLETION_PORT, useClass: OpenAiChatCompletionAdapter },
    { provide: SUMMARIZATION_PORT, useClass: OpenAiSummarizationAdapter },
    { provide: INTENT_CLASSIFIER_PORT, useClass: OpenAiIntentClassifierAdapter },
    { provide: STREAMING_TRANSCRIPTION_PORT, useClass: OpenAiStreamingTranscriptionAdapter },
    { provide: UTTERANCE_TRANSCRIPTION_PORT, useClass: OpenAiUtteranceTranscriptionAdapter },
    OpenAiChatStreamAdapter,
    {
      provide: SPEECH_SYNTHESIS_PORT,
      inject: [ConfigService, OpenAiService, AiAvailabilityService],
      useFactory: (config: ConfigService, openai: OpenAiService, availability: AiAvailabilityService) =>
        new OpenAiSpeechSynthesisAdapter(openai.client, availability, {
          model: config.get<string>('assistant.ttsModel') ?? 'gpt-4o-mini-tts',
          voice: config.get<string>('assistant.ttsVoice') ?? 'alloy',
        }),
    },
    {
      // Strategy: assistant answers with web search (current prices, news...) unless disabled.
      provide: CHAT_STREAM_PORT,
      inject: [ConfigService, OpenAiService, AiAvailabilityService, OpenAiChatStreamAdapter],
      useFactory: (
        config: ConfigService,
        openai: OpenAiService,
        availability: AiAvailabilityService,
        plain: OpenAiChatStreamAdapter,
      ) => config.get<boolean>('assistant.webSearch')
        ? new OpenAiWebSearchChatStreamAdapter(openai.client, availability, {
          model: config.get<string>('assistant.model') ?? 'gpt-4o-mini',
          toolType: config.get<string>('assistant.webSearchTool') ?? 'web_search',
          country: config.get<string>('assistant.searchCountry') || undefined,
        })
        : plain,
    },
    { provide: AiAvailabilityService, useFactory: () => new AiAvailabilityService() },
    {
      provide: OpenAiQuotaProbe,
      inject: [OpenAiService, AiAvailabilityService],
      useFactory: (openai: OpenAiService, availability: AiAvailabilityService) => new OpenAiQuotaProbe(openai, availability),
    },
  ],
  exports: [TRANSCRIPTION_PORT, EMBEDDING_PORT, CHAT_COMPLETION_PORT, SUMMARIZATION_PORT, INTENT_CLASSIFIER_PORT, STREAMING_TRANSCRIPTION_PORT,
    UTTERANCE_TRANSCRIPTION_PORT, CHAT_STREAM_PORT, AiAvailabilityService, OpenAiQuotaProbe,
    SPEECH_SYNTHESIS_PORT],
})
export class AiModule {}
