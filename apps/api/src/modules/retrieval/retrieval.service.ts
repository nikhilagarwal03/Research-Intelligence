import { Inject, Injectable } from '@nestjs/common';
import {
  RerankedChunkDto,
  RetrievalMethod,
  RetrievedChunkDto,
} from '@research-intelligence/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { EMBEDDING_PROVIDER, EmbeddingProvider } from '../providers/embedding.interface';
import { RERANKER_PROVIDER, RerankerProvider } from '../providers/reranker.interface';
import { QdrantVectorService } from '../vector/qdrant-vector.service';
import { Bm25RetrieverService } from './bm25-retriever.service';

export interface RetrievalOutput {
  method: RetrievalMethod;
  chunks: RetrievedChunkDto[];
  rerankedResults: RerankedChunkDto[] | null;
  retrievalSettings: Record<string, unknown>;
  queryEmbeddingMs: number | null;
  searchMs: number;
  rerankingMs: number | null;
}

@Injectable()
export class RetrievalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vectorService: QdrantVectorService,
    private readonly bm25Retriever: Bm25RetrieverService,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddingProvider: EmbeddingProvider,
    @Inject(RERANKER_PROVIDER) private readonly rerankerProvider: RerankerProvider,
  ) {}

  fuseReciprocalRank(
    lists: RetrievedChunkDto[][],
    limit: number,
    rrfK = 60,
  ): RetrievedChunkDto[] {
    const scoreByChunkId = new Map<string, number>();
    const chunkById = new Map<string, RetrievedChunkDto>();

    for (const list of lists) {
      list.forEach((chunk, index) => {
        const rank = index + 1;
        const contribution = 1 / (rrfK + rank);
        scoreByChunkId.set(chunk.chunkId, (scoreByChunkId.get(chunk.chunkId) ?? 0) + contribution);
        if (!chunkById.has(chunk.chunkId)) {
          chunkById.set(chunk.chunkId, chunk);
        }
      });
    }

    return Array.from(scoreByChunkId.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([chunkId, rrfScore]) => {
        const base = chunkById.get(chunkId)!;
        return {
          ...base,
          score: rrfScore,
          scoreType: 'rrf' as const,
        };
      });
  }

  private async denseRetrieve(params: {
    userId: string;
    knowledgeBaseId: string;
    query: string;
    limit: number;
  }): Promise<{ chunks: RetrievedChunkDto[]; queryEmbeddingMs: number; searchMs: number }> {
    const embedStart = Date.now();
    const embedResult = await this.embeddingProvider.embedTexts([params.query]);
    const queryEmbeddingMs = Date.now() - embedStart;

    const queryVector = embedResult.vectors[0];
    if (!queryVector || queryVector.length === 0) {
      return { chunks: [], queryEmbeddingMs, searchMs: 0 };
    }

    const searchStart = Date.now();
    const vectorHits = await this.vectorService.searchChunks({
      vector: queryVector,
      userId: params.userId,
      knowledgeBaseId: params.knowledgeBaseId,
      limit: params.limit,
    });
    const searchMs = Date.now() - searchStart;

    if (vectorHits.length === 0) {
      return { chunks: [], queryEmbeddingMs, searchMs };
    }

    const chunkIds = vectorHits.map((h) => h.chunkId);
    const dbChunks = await this.prisma.chunk.findMany({
      where: {
        id: { in: chunkIds },
        userId: params.userId,
        knowledgeBaseId: params.knowledgeBaseId,
        isActive: true,
      },
      include: {
        document: {
          select: { id: true, title: true },
        },
      },
    });

    const chunkById = new Map(dbChunks.map((c) => [c.id, c]));
    const ordered: RetrievedChunkDto[] = [];

    for (const hit of vectorHits) {
      const chunk = chunkById.get(hit.chunkId);
      if (!chunk) continue;
      ordered.push({
        chunkId: chunk.id,
        documentId: chunk.documentId,
        documentTitle: chunk.document.title,
        chunkOrder: chunk.chunkOrder,
        text: chunk.text,
        pageNumber: chunk.pageNumber,
        sectionTitle: chunk.sectionTitle,
        score: hit.score,
        scoreType: 'cosine_similarity',
      });
    }

    return { chunks: ordered, queryEmbeddingMs, searchMs };
  }

  async retrieve(params: {
    userId: string;
    knowledgeBaseId: string;
    query: string;
    topK?: number;
    method?: RetrievalMethod;
  }): Promise<RetrievalOutput> {
    const topK = params.topK ?? 6;
    const method = params.method ?? RetrievalMethod.Dense;

    if (method === RetrievalMethod.BM25) {
      const searchStart = Date.now();
      const chunks = await this.bm25Retriever.search({
        userId: params.userId,
        knowledgeBaseId: params.knowledgeBaseId,
        query: params.query,
        limit: topK,
      });
      return {
        method,
        chunks,
        rerankedResults: null,
        retrievalSettings: { topK, method },
        queryEmbeddingMs: null,
        searchMs: Date.now() - searchStart,
        rerankingMs: null,
      };
    }

    if (method === RetrievalMethod.Dense) {
      const dense = await this.denseRetrieve({
        userId: params.userId,
        knowledgeBaseId: params.knowledgeBaseId,
        query: params.query,
        limit: topK,
      });
      return {
        method,
        chunks: dense.chunks,
        rerankedResults: null,
        retrievalSettings: { topK, method },
        queryEmbeddingMs: dense.queryEmbeddingMs,
        searchMs: dense.searchMs,
        rerankingMs: null,
      };
    }

    const candidateK = Math.max(topK * 2, 12);
    const rrfK = 60;

    const searchStart = Date.now();
    const [bm25Chunks, dense] = await Promise.all([
      this.bm25Retriever.search({
        userId: params.userId,
        knowledgeBaseId: params.knowledgeBaseId,
        query: params.query,
        limit: candidateK,
      }),
      this.denseRetrieve({
        userId: params.userId,
        knowledgeBaseId: params.knowledgeBaseId,
        query: params.query,
        limit: candidateK,
      }),
    ]);

    const fused = this.fuseReciprocalRank(
      [dense.chunks, bm25Chunks],
      method === RetrievalMethod.HybridRerank ? candidateK : topK,
      rrfK,
    );
    const totalSearchMs = Date.now() - searchStart;

    if (method === RetrievalMethod.Hybrid || fused.length === 0) {
      return {
        method,
        chunks: fused.slice(0, topK),
        rerankedResults: null,
        retrievalSettings: { topK, candidateK, rrfK, method },
        queryEmbeddingMs: dense.queryEmbeddingMs,
        searchMs: totalSearchMs,
        rerankingMs: null,
      };
    }

    const rerankStart = Date.now();
    const rerankedItems = await this.rerankerProvider.rerank(
      params.query,
      fused.map((c) => ({ chunkId: c.chunkId, text: c.text })),
      topK,
    );
    const rerankingMs = Date.now() - rerankStart;

    const fusedById = new Map(fused.map((c, idx) => [c.chunkId, { chunk: c, originalRank: idx + 1 }]));
    const rerankedResults: RerankedChunkDto[] = [];
    const finalChunks: RetrievedChunkDto[] = [];

    rerankedItems.forEach((item, idx) => {
      const entry = fusedById.get(item.chunkId);
      if (!entry) return;
      rerankedResults.push({
        chunkId: item.chunkId,
        originalRank: entry.originalRank,
        newRank: idx + 1,
        rerankScore: item.score,
      });
      finalChunks.push({
        ...entry.chunk,
        score: item.score,
        scoreType: 'rerank',
      });
    });

    return {
      method,
      chunks: finalChunks,
      rerankedResults,
      retrievalSettings: {
        topK,
        candidateK,
        rrfK,
        method,
        reranker: this.rerankerProvider.getRerankerInfo(),
      },
      queryEmbeddingMs: dense.queryEmbeddingMs,
      searchMs: totalSearchMs,
      rerankingMs,
    };
  }
}
