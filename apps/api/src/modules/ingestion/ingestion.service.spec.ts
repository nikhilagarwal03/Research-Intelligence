import { DocumentStatus } from '@research-intelligence/shared';
import { Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { EmbeddingProvider } from '../providers/embedding.interface';
import { StorageProvider } from '../storage/storage.interface';
import { QdrantVectorService } from '../vector/qdrant-vector.service';
import { ChunkerService } from './chunker.service';
import { DocumentParserService } from './document-parser.service';
import { IngestionJobPayload, IngestionService } from './ingestion.service';

describe('IngestionService', () => {
  let service: IngestionService;
  let prisma: {
    document: { findUnique: jest.Mock; update: jest.Mock };
    documentProcessingJob: { create: jest.Mock; update: jest.Mock };
    chunk: { create: jest.Mock; updateMany: jest.Mock; deleteMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let storageProvider: jest.Mocked<StorageProvider>;
  let embeddingProvider: jest.Mocked<EmbeddingProvider>;
  let vectorService: jest.Mocked<QdrantVectorService>;
  let queue: jest.Mocked<Queue<IngestionJobPayload>>;

  beforeEach(() => {
    prisma = {
      document: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      documentProcessingJob: {
        create: jest.fn(),
        update: jest.fn(),
      },
      chunk: {
        create: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
    };

    storageProvider = {
      save: jest.fn(),
      read: jest.fn(),
      delete: jest.fn(),
      exists: jest.fn(),
    };

    embeddingProvider = {
      getModelInfo: jest.fn().mockReturnValue({ provider: 'openai', model: 'm1', version: 'v1' }),
      embedTexts: jest.fn(),
    };

    vectorService = {
      upsertChunks: jest.fn().mockResolvedValue(undefined),
      deleteByDocumentId: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<QdrantVectorService>;

    queue = {
      add: jest.fn().mockResolvedValue({ id: 'bull-1' }),
    } as unknown as jest.Mocked<Queue<IngestionJobPayload>>;

    service = new IngestionService(
      prisma as unknown as PrismaService,
      new DocumentParserService(),
      new ChunkerService(),
      vectorService,
      storageProvider,
      embeddingProvider,
      queue,
    );
  });

  it('indexes a document, activates new version chunks, and cleans up old version vectors', async () => {
    prisma.document.findUnique.mockResolvedValue({
      id: 'doc-1',
      userId: 'user-1',
      knowledgeBaseId: 'kb-1',
      fileType: 'md',
      storageKey: 'users/user-1/doc.md',
      author: null,
      activeVersion: 1,
      status: DocumentStatus.Queued,
    });
    storageProvider.read.mockResolvedValue(Buffer.from('# Title\nResearch content.'));
    embeddingProvider.embedTexts.mockResolvedValue({
      vectors: [[0.1, 0.2, 0.3]],
      model: 'text-embedding-3-small',
      version: 'v1',
      dimensions: 3,
    });
    prisma.chunk.create.mockResolvedValue({
      id: 'chunk-1',
      userId: 'user-1',
      knowledgeBaseId: 'kb-1',
      documentId: 'doc-1',
      documentVersion: 2,
      pageNumber: null,
      sectionTitle: 'Title',
    });

    await service.processDocument('doc-1', 'job-1', 1);

    expect(vectorService.upsertChunks).toHaveBeenCalledTimes(1);
    expect(prisma.document.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'doc-1' },
        data: expect.objectContaining({
          status: DocumentStatus.Indexed,
          activeVersion: 2,
          chunkCount: 1,
        }),
      }),
    );
    expect(vectorService.deleteByDocumentId).toHaveBeenCalledWith('doc-1', 1);
    expect(prisma.chunk.updateMany).toHaveBeenCalledWith({
      where: {
        documentId: 'doc-1',
        documentVersion: { not: 2 },
      },
      data: { isActive: false },
    });
    expect(prisma.chunk.deleteMany).toHaveBeenCalledWith({
      where: {
        documentId: 'doc-1',
        isActive: false,
      },
    });
  });

  it('marks document Failed and cleans up partial chunks when embedding fails', async () => {
    prisma.document.findUnique.mockResolvedValue({
      id: 'doc-1',
      userId: 'user-1',
      knowledgeBaseId: 'kb-1',
      fileType: 'txt',
      storageKey: 'users/user-1/doc.txt',
      author: null,
      activeVersion: 1,
      status: DocumentStatus.Queued,
    });
    storageProvider.read.mockResolvedValue(Buffer.from('Some text'));
    embeddingProvider.embedTexts.mockRejectedValue(new Error('Embedding key missing'));

    await expect(service.processDocument('doc-1', 'job-1', 1)).rejects.toThrow(
      'Embedding key missing',
    );

    expect(prisma.document.update).toHaveBeenCalledWith({
      where: { id: 'doc-1' },
      data: {
        status: DocumentStatus.Failed,
        errorMessage: 'Embedding key missing',
      },
    });
    expect(vectorService.deleteByDocumentId).toHaveBeenCalledWith('doc-1', 2);
  });
});
