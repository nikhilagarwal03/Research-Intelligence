import { InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OpenAiCompatibleLlmProvider } from './openai-compatible-llm.provider';
import { OpenAiEmbeddingProvider } from './openai-embedding.provider';

describe('Provider timeout and error handling', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('returns a clear timeout error when embedding provider aborts', async () => {
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';
    global.fetch = jest.fn().mockRejectedValue(abortError) as unknown as typeof fetch;

    const config = {
      get: jest.fn((key: string, fallback = '') => {
        if (key === 'OPENAI_API_KEY') return 'test-key';
        return fallback;
      }),
    } as unknown as ConfigService;

    const provider = new OpenAiEmbeddingProvider(config);
    await expect(provider.embedTexts(['hello'])).rejects.toThrow(
      'Embedding provider request timed out',
    );
  });

  it('returns a clear timeout error when LLM provider aborts', async () => {
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';
    global.fetch = jest.fn().mockRejectedValue(abortError) as unknown as typeof fetch;

    const config = {
      get: jest.fn((key: string, fallback = '') => {
        if (key === 'OPENROUTER_API_KEY') return 'test-key';
        return fallback;
      }),
    } as unknown as ConfigService;

    const provider = new OpenAiCompatibleLlmProvider(config);
    await expect(
      provider.complete([{ role: 'user', content: 'Hi' }]),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });
});
