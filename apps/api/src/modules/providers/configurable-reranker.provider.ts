import { Inject, Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LLM_PROVIDER, LlmProvider } from './llm.interface';
import { RerankCandidate, RerankedItem, RerankerProvider } from './reranker.interface';

interface HttpRerankResponse {
  results?: Array<{ index: number; relevance_score?: number; score?: number }>;
}

@Injectable()
export class ConfigurableRerankerProvider implements RerankerProvider {
  private readonly providerName: string;
  private readonly model: string;
  private readonly rerankUrl: string;
  private readonly apiKey: string;

  constructor(
    private readonly configService: ConfigService,
    @Inject(LLM_PROVIDER) private readonly llmProvider: LlmProvider,
  ) {
    this.providerName = this.configService.get<string>('RERANKER_PROVIDER', 'llm');
    this.model = this.configService.get<string>('RERANKER_MODEL', 'default');
    this.rerankUrl = this.configService.get<string>('RERANKER_URL', '').trim();
    this.apiKey = this.configService.get<string>('RERANKER_API_KEY', '').trim();
  }

  getRerankerInfo(): { provider: string; model: string; version: string } {
    if (this.providerName === 'http' && this.rerankUrl) {
      return { provider: 'http', model: this.model, version: 'v1' };
    }
    const llmInfo = this.llmProvider.getModelInfo();
    return { provider: `llm:${llmInfo.provider}`, model: llmInfo.model, version: 'v1' };
  }

  async rerank(
    query: string,
    candidates: RerankCandidate[],
    topN: number,
  ): Promise<RerankedItem[]> {
    if (candidates.length === 0) return [];

    if (this.providerName === 'http' && this.rerankUrl) {
      return this.rerankViaHttp(query, candidates, topN);
    }

    return this.rerankViaLlm(query, candidates, topN);
  }

  private async rerankViaHttp(
    query: string,
    candidates: RerankCandidate[],
    topN: number,
  ): Promise<RerankedItem[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);

    try {
      const response = await fetch(this.rerankUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: this.model,
          query,
          documents: candidates.map((c) => c.text),
          top_n: topN,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new InternalServerErrorException(
          `Reranker request failed (${response.status}): ${text.slice(0, 200)}`,
        );
      }

      const data = (await response.json()) as HttpRerankResponse;
      const items = (data.results ?? [])
        .filter((r) => r.index >= 0 && r.index < candidates.length)
        .map((r) => ({
          chunkId: candidates[r.index].chunkId,
          score: r.relevance_score ?? r.score ?? 0,
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, topN);

      return items;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async rerankViaLlm(
    query: string,
    candidates: RerankCandidate[],
    topN: number,
  ): Promise<RerankedItem[]> {
    const numbered = candidates
      .map((c, idx) => `[${idx}] ${c.text.slice(0, 500)}`)
      .join('\n\n');

    const completion = await this.llmProvider.complete([
      {
        role: 'system',
        content:
          'You are a relevance reranker. Score each passage from 0.0 to 1.0 for how directly it helps answer the query. Return ONLY a JSON array of objects like [{"index":0,"score":0.95}].',
      },
      {
        role: 'user',
        content: `Query: ${query}\n\nPassages:\n${numbered}`,
      },
    ]);

    const jsonMatch = /\[[\s\S]*\]/.exec(completion.content);
    if (!jsonMatch) {
      return candidates.slice(0, topN).map((c, idx) => ({
        chunkId: c.chunkId,
        score: Math.max(0, 1 - idx * 0.05),
      }));
    }

    try {
      const parsed = JSON.parse(jsonMatch[0]) as Array<{ index: number; score: number }>;
      const valid = parsed
        .filter(
          (item) =>
            typeof item.index === 'number' &&
            item.index >= 0 &&
            item.index < candidates.length &&
            typeof item.score === 'number',
        )
        .map((item) => ({
          chunkId: candidates[item.index].chunkId,
          score: item.score,
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, topN);

      return valid.length > 0
        ? valid
        : candidates.slice(0, topN).map((c, idx) => ({
            chunkId: c.chunkId,
            score: Math.max(0, 1 - idx * 0.05),
          }));
    } catch {
      return candidates.slice(0, topN).map((c, idx) => ({
        chunkId: c.chunkId,
        score: Math.max(0, 1 - idx * 0.05),
      }));
    }
  }
}
