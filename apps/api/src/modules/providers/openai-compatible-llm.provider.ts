import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LlmChatMessage, LlmCompletionResult, LlmProvider } from './llm.interface';

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{ message?: { content?: string } }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

@Injectable()
export class OpenAiCompatibleLlmProvider implements LlmProvider {
  private readonly providerName: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(private readonly configService: ConfigService) {
    this.providerName = this.configService.get<string>('LLM_PROVIDER', 'openrouter');
    this.model = this.configService.get<string>('LLM_MODEL', 'openai/gpt-4o-mini');

    const configuredBase = this.configService.get<string>('LLM_BASE_URL', '').trim();
    if (configuredBase) {
      this.baseUrl = configuredBase.replace(/\/+$/, '');
    } else if (this.providerName === 'openrouter') {
      this.baseUrl = 'https://openrouter.ai/api/v1';
    } else {
      this.baseUrl = 'https://api.openai.com/v1';
    }

    const openRouterKey = this.configService.get<string>('OPENROUTER_API_KEY', '');
    const openAiKey = this.configService.get<string>('OPENAI_API_KEY', '');
    this.apiKey = this.providerName === 'openrouter' ? openRouterKey || openAiKey : openAiKey || openRouterKey;
  }

  getModelInfo(): { provider: string; model: string } {
    return {
      provider: this.providerName,
      model: this.model,
    };
  }

  async complete(
    messages: LlmChatMessage[],
    options: { temperature?: number } = {},
  ): Promise<LlmCompletionResult> {
    if (!this.apiKey) {
      throw new InternalServerErrorException(
        'LLM provider API key (OPENROUTER_API_KEY or OPENAI_API_KEY) is not configured',
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45_000);

    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature: options.temperature ?? 0.1,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        throw new InternalServerErrorException(
          `LLM completion failed (${response.status}): ${errorText.slice(0, 300)}`,
        );
      }

      const payload = (await response.json()) as ChatCompletionResponse;
      const content = payload.choices?.[0]?.message?.content?.trim();

      if (!content) {
        throw new InternalServerErrorException('LLM returned an empty response');
      }

      return {
        content,
        model: payload.model ?? this.model,
        inputTokens: payload.usage?.prompt_tokens ?? null,
        outputTokens: payload.usage?.completion_tokens ?? null,
        totalTokens: payload.usage?.total_tokens ?? null,
      };
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        throw new InternalServerErrorException('LLM provider request timed out');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}
