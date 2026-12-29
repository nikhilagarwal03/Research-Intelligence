import { Module } from '@nestjs/common';
import { ConfigurableRerankerProvider } from './configurable-reranker.provider';
import { EMBEDDING_PROVIDER } from './embedding.interface';
import { LLM_PROVIDER } from './llm.interface';
import { OpenAiCompatibleLlmProvider } from './openai-compatible-llm.provider';
import { OpenAiEmbeddingProvider } from './openai-embedding.provider';
import { RERANKER_PROVIDER } from './reranker.interface';

@Module({
  providers: [
    {
      provide: EMBEDDING_PROVIDER,
      useClass: OpenAiEmbeddingProvider,
    },
    {
      provide: LLM_PROVIDER,
      useClass: OpenAiCompatibleLlmProvider,
    },
    {
      provide: RERANKER_PROVIDER,
      useClass: ConfigurableRerankerProvider,
    },
  ],
  exports: [EMBEDDING_PROVIDER, LLM_PROVIDER, RERANKER_PROVIDER],
})
export class ProvidersModule {}
