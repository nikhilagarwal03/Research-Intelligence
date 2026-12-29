import { RetrievalMethod } from '@research-intelligence/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { EmbeddingProvider } from '../providers/embedding.interface';
import { RerankerProvider } from '../providers/reranker.interface';
import { QdrantVectorService } from '../vector/qdrant-vector.service';
import { Bm25RetrieverService } from './bm25-retriever.service';
import { RetrievalService } from './retrieval.service';

describe('RetrievalService', () => {
  let service: RetrievalService;
  let prisma: { chunk: { findMany: jest.Mock } };
  let vectorService: jest.Mocked<QdrantVectorService>;
  let bm25Retriever: jest.Mocked<Bm25RetrieverService>;
  let embeddingProvider: jest.Mocked<EmbeddingProvider>;
  let rerankerProvider: jest.Mocked<RerankerProvider>;

  beforeEach(() => {
    prisma = {
      chunk: { findMany: jest.fn() },
    };
    vectorService = {
      searchChunks: jest.fn(),
    } as unknown as jest.Mocked<QdrantVectorService>;
    bm25Retriever = {
      search: jest.fn(),
    } as unknown as jest.Mocked<Bm25RetrieverService>;
    embeddingProvider = {
      getModelInfo: jest.fn(),
      embedTexts: jest.fn().mockResolvedValue({
        vectors: [[0.1, 0.2]],
        model: 'embed-m1',
        version: 'v1',
        dimensions: 2,
      }),
    };
    rerankerProvider = {
      getRerankerInfo: jest.fn().mockReturnValue({ provider: 'llm', model: 'm1', version: 'v1' }),
      rerank: jest.fn(),
    };

    service = new RetrievalService(
      prisma as unknown as PrismaService,
      vectorService,
      bm25Retriever,
      embeddingProvider,
      rerankerProvider,
    );
  });

  it('runs BM25 retrieval without calling embedding provider', async () => {
    bm25Retriever.search.mockResolvedValue([
      {
        chunkId: 'c1',
        documentId: 'd1',
        documentTitle: 'Doc 1',
        chunkOrder: 0,
        text: 'BM25 match',
        pageNumber: 1,
        sectionTitle: null,
        score: 2.4,
        scoreType: 'bm25',
      },
    ]);

    const res = await service.retrieve({
      userId: 'u1',
      knowledgeBaseId: 'kb1',
      query: 'match',
      method: RetrievalMethod.BM25,
      topK: 5,
    });

    expect(embeddingProvider.embedTexts).not.toHaveBeenCalled();
    expect(res.method).toBe(RetrievalMethod.BM25);
    expect(res.queryEmbeddingMs).toBeNull();
    expect(res.chunks).toHaveLength(1);
  });

  it('fuses Dense and BM25 results with RRF in Hybrid mode', async () => {
    bm25Retriever.search.mockResolvedValue([
      {
        chunkId: 'c1',
        documentId: 'd1',
        documentTitle: 'Doc 1',
        chunkOrder: 0,
        text: 'Chunk 1',
        pageNumber: 1,
        sectionTitle: null,
        score: 2.0,
        scoreType: 'bm25',
      },
      {
        chunkId: 'c2',
        documentId: 'd1',
        documentTitle: 'Doc 1',
        chunkOrder: 1,
        text: 'Chunk 2',
        pageNumber: 2,
        sectionTitle: null,
        score: 1.0,
        scoreType: 'bm25',
      },
    ]);

    vectorService.searchChunks.mockResolvedValue([
      { chunkId: 'c2', score: 0.9 },
      { chunkId: 'c3', score: 0.8 },
    ]);
    prisma.chunk.findMany.mockResolvedValue([
      {
        id: 'c2',
        documentId: 'd1',
        chunkOrder: 1,
        text: 'Chunk 2',
        pageNumber: 2,
        sectionTitle: null,
        document: { id: 'd1', title: 'Doc 1' },
      },
      {
        id: 'c3',
        documentId: 'd2',
        chunkOrder: 0,
        text: 'Chunk 3',
        pageNumber: 1,
        sectionTitle: null,
        document: { id: 'd2', title: 'Doc 2' },
      },
    ]);

    const res = await service.retrieve({
      userId: 'u1',
      knowledgeBaseId: 'kb1',
      query: 'test',
      method: RetrievalMethod.Hybrid,
      topK: 3,
    });

    // c2 appears in both Dense (#1) and BM25 (#2), so it should rank first in RRF
    expect(res.chunks[0].chunkId).toBe('c2');
    expect(res.chunks[0].scoreType).toBe('rrf');
    expect(res.rerankedResults).toBeNull();
  });

  it('reranks hybrid candidates in HybridRerank mode and records rerankedResults', async () => {
    bm25Retriever.search.mockResolvedValue([
      {
        chunkId: 'c1',
        documentId: 'd1',
        documentTitle: 'Doc 1',
        chunkOrder: 0,
        text: 'Chunk 1',
        pageNumber: 1,
        sectionTitle: null,
        score: 2.0,
        scoreType: 'bm25',
      },
    ]);
    vectorService.searchChunks.mockResolvedValue([{ chunkId: 'c2', score: 0.9 }]);
    prisma.chunk.findMany.mockResolvedValue([
      {
        id: 'c2',
        documentId: 'd1',
        chunkOrder: 1,
        text: 'Chunk 2',
        pageNumber: 2,
        sectionTitle: null,
        document: { id: 'd1', title: 'Doc 1' },
      },
    ]);
    rerankerProvider.rerank.mockResolvedValue([
      { chunkId: 'c1', score: 0.98 },
      { chunkId: 'c2', score: 0.42 },
    ]);

    const res = await service.retrieve({
      userId: 'u1',
      knowledgeBaseId: 'kb1',
      query: 'test',
      method: RetrievalMethod.HybridRerank,
      topK: 2,
    });

    expect(res.chunks[0].chunkId).toBe('c1');
    expect(res.chunks[0].scoreType).toBe('rerank');
    expect(res.rerankedResults).toHaveLength(2);
    expect(res.rerankingMs).not.toBeNull();
  });
});
