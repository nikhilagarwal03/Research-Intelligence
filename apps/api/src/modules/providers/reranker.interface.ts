export const RERANKER_PROVIDER = Symbol('RERANKER_PROVIDER');

export interface RerankCandidate {
  chunkId: string;
  text: string;
}

export interface RerankedItem {
  chunkId: string;
  score: number;
}

export interface RerankerProvider {
  getRerankerInfo(): { provider: string; model: string; version: string };
  rerank(query: string, candidates: RerankCandidate[], topN: number): Promise<RerankedItem[]>;
}
