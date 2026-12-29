import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmbeddingProvider, EmbeddingResult } from './embedding.interface';

interface OpenAiEmbeddingResponse {
  data: Array<{ index: number; embedding: number[] }>;
  model?: string;
}

@Injectable()
export class OpenAiEmbeddingProvider implements EmbeddingProvider {
  private readonly providerName: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(private readonly configService: ConfigService) {
    this.providerName = this.configService.get<string>('EMBEDDING_PROVIDER', 'openai');
    this.model = this.configService.get<string>('EMBEDDING_MODEL', 'text-embedding-3-small');

    const configuredBase = this.configService.get<string>('EMBEDDING_BASE_URL', '').trim();
    if (configuredBase) {
      this.baseUrl = configuredBase.replace(/\/+$/, '');
    } else if (this.providerName === 'openrouter') {
      this.baseUrl = 'https://openrouter.ai/api/v1';
    } else if (this.providerName === 'ollama') {
      this.baseUrl = 'http://localhost:11434/v1';
    } else {
      this.baseUrl = 'https://api.openai.com/v1';
    }

    const openAiKey = this.configService.get<string>('OPENAI_API_KEY', '').trim();
    const openRouterKey = this.configService.get<string>('OPENROUTER_API_KEY', '').trim();
    this.apiKey =
      this.providerName === 'openrouter'
        ? openRouterKey || openAiKey
        : this.providerName === 'ollama'
          ? openAiKey || 'ollama'
          : openAiKey || openRouterKey;
  }

  getModelInfo(): { provider: string; model: string; version: string } {
    return {
      provider: this.providerName,
      model: this.model,
      version: 'v1',
    };
  }

  async embedTexts(texts: string[]): Promise<EmbeddingResult> {
    if (texts.length === 0) {
      return {
        vectors: [],
        model: this.model,
        version: 'v1',
        dimensions: 0,
      };
    }

    if (!this.apiKey) {
      throw new InternalServerErrorException(
        'Embedding provider API key (OPENAI_API_KEY) is not configured',
      );
    }

    const batchSize = 64;
    const allVectors: number[][] = [];
    let dimensions = 0;

    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30_000);

      try {
        const response = await fetch(`${this.baseUrl}/embeddings`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            model: this.model,
            input: batch,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const errorText = await response.text().catch(() => '');
          throw new InternalServerErrorException(
            `Embedding request failed (${response.status}): ${errorText.slice(0, 300)}`,
          );
        }

        const payload = (await response.json()) as OpenAiEmbeddingResponse;
        const sorted = [...payload.data].sort((a, b) => a.index - b.index);
        for (const item of sorted) {
          if (dimensions === 0) {
            dimensions = item.embedding.length;
          }
          allVectors.push(item.embedding);
        }
      } catch (error) {
        if ((error as Error).name === 'AbortError') {
          throw new InternalServerErrorException('Embedding provider request timed out');
        }
        throw error;
      } finally {
        clearTimeout(timeout);
      }
    }

    return {
      vectors: allVectors,
      model: this.model,
      version: 'v1',
      dimensions,
    };
  }
}
