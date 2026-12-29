export const EMBEDDING_PROVIDER = Symbol('EMBEDDING_PROVIDER');

export interface EmbeddingResult {
  vectors: number[][];
  model: string;
  version: string;
  dimensions: number;
}

export interface EmbeddingProvider {
  getModelInfo(): { provider: string; model: string; version: string };
  embedTexts(texts: string[]): Promise<EmbeddingResult>;
}
