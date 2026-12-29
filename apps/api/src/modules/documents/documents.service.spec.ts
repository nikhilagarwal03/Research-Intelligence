import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { IngestionService } from '../ingestion/ingestion.service';
import { KnowledgeBasesService } from '../knowledge-bases/knowledge-bases.service';
import { StorageProvider } from '../storage/storage.interface';
import { QdrantVectorService } from '../vector/qdrant-vector.service';
import { DocumentsService } from './documents.service';

describe('DocumentsService', () => {
  let service: DocumentsService;
  let prisma: {
    document: {
      create: jest.Mock;
      findUnique: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    chunk: { findMany: jest.Mock };
    documentProcessingJob: { findMany: jest.Mock };
  };
  let storageProvider: jest.Mocked<StorageProvider>;
  let knowledgeBasesService: jest.Mocked<KnowledgeBasesService>;
  let ingestionService: jest.Mocked<IngestionService>;
  let vectorService: jest.Mocked<QdrantVectorService>;

  beforeEach(() => {
    prisma = {
      document: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      chunk: { findMany: jest.fn().mockResolvedValue([]) },
      documentProcessingJob: { findMany: jest.fn().mockResolvedValue([]) },
    };
    storageProvider = {
      save: jest.fn(),
      read: jest.fn(),
      delete: jest.fn(),
      exists: jest.fn(),
    };
    knowledgeBasesService = {
      listForUser: jest.fn(),
      findOwnedById: jest.fn(),
    } as unknown as jest.Mocked<KnowledgeBasesService>;
    ingestionService = {
      enqueueDocument: jest.fn().mockResolvedValue('job-1'),
    } as unknown as jest.Mocked<IngestionService>;
    vectorService = {
      deleteByDocumentId: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<QdrantVectorService>;

    const configService = {
      get: jest.fn().mockReturnValue(25),
    } as unknown as ConfigService;

    service = new DocumentsService(
      prisma as unknown as PrismaService,
      knowledgeBasesService,
      configService,
      ingestionService,
      vectorService,
      storageProvider,
    );
  });

  it('cleans up stored file if database creation fails', async () => {
    knowledgeBasesService.findOwnedById.mockResolvedValue({
      id: 'kb-1',
      userId: 'user-1',
      name: 'Default',
      description: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    storageProvider.save.mockResolvedValue({
      storageKey: 'users/user-1/kbs/kb-1/test.txt',
      size: 11,
      checksum: 'abc',
    });
    prisma.document.create.mockRejectedValue(new Error('DB write error'));

    const file = {
      originalname: 'test.txt',
      mimetype: 'text/plain',
      size: 11,
      buffer: Buffer.from('hello world'),
    } as Express.Multer.File;

    await expect(service.uploadDocument('user-1', 'kb-1', file)).rejects.toThrow('DB write error');
    expect(storageProvider.delete).toHaveBeenCalledWith('users/user-1/kbs/kb-1/test.txt');
  });

  it('blocks another user from viewing or deleting a document', async () => {
    prisma.document.findUnique.mockResolvedValue({
      id: 'doc-1',
      userId: 'user-1',
      knowledgeBaseId: 'kb-1',
      title: 'Private Paper',
      originalFileName: 'paper.pdf',
      fileType: 'pdf',
      mimeType: 'application/pdf',
      fileSize: 100,
      storageKey: 'key',
      checksum: 'sum',
      status: 'Uploaded',
      author: null,
      pageCount: null,
      chunkCount: 0,
      extractedMetadata: null,
      extractedText: null,
      errorMessage: null,
      activeVersion: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(service.getDocumentDetails('user-2', 'doc-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.deleteDocument('user-2', 'doc-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('deletes vectors when deleting an owned document', async () => {
    prisma.document.findUnique.mockResolvedValue({
      id: 'doc-1',
      userId: 'user-1',
      storageKey: 'users/user-1/doc.pdf',
    });

    await service.deleteDocument('user-1', 'doc-1');

    expect(vectorService.deleteByDocumentId).toHaveBeenCalledWith('doc-1');
    expect(storageProvider.delete).toHaveBeenCalledWith('users/user-1/doc.pdf');
    expect(prisma.document.delete).toHaveBeenCalledWith({ where: { id: 'doc-1' } });
  });
});
