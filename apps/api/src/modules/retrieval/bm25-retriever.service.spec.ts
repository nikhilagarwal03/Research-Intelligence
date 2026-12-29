import { PrismaService } from '../../prisma/prisma.service';
import { Bm25RetrieverService } from './bm25-retriever.service';

describe('Bm25RetrieverService', () => {
  let service: Bm25RetrieverService;
  let prisma: {
    chunk: {
      findMany: jest.Mock;
    };
  };

  beforeEach(() => {
    prisma = {
      chunk: {
        findMany: jest.fn(),
      },
    };
    service = new Bm25RetrieverService(prisma as unknown as PrismaService);
  });

  it('ranks chunks with higher keyword relevance first and scopes by userId & knowledgeBaseId', async () => {
    prisma.chunk.findMany.mockResolvedValue([
      {
        id: 'c1',
        documentId: 'doc-1',
        chunkOrder: 0,
        text: 'General introduction to machine learning.',
        pageNumber: 1,
        sectionTitle: 'Intro',
        document: { id: 'doc-1', title: 'ML Basics' },
      },
      {
        id: 'c2',
        documentId: 'doc-2',
        chunkOrder: 0,
        text: 'Qdrant vector search and BM25 keyword retrieval with Qdrant filtering.',
        pageNumber: 3,
        sectionTitle: 'Retrieval',
        document: { id: 'doc-2', title: 'RAG Systems' },
      },
    ]);

    const results = await service.search({
      userId: 'user-1',
      knowledgeBaseId: 'kb-1',
      query: 'Qdrant keyword retrieval',
      limit: 5,
    });

    expect(prisma.chunk.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'user-1',
          knowledgeBaseId: 'kb-1',
          isActive: true,
        },
      }),
    );
    expect(results).toHaveLength(1);
    expect(results[0].chunkId).toBe('c2');
    expect(results[0].scoreType).toBe('bm25');
  });
});
