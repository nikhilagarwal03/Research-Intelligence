import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Chunk, Document, DocumentProcessingJob, Prisma } from '@prisma/client';
import {
  ChunkDto,
  DocumentDetailDto,
  DocumentProcessingJobDto,
  DocumentStatus,
  DocumentSummaryDto,
  PaginatedDocumentsDto,
  SupportedFileType,
} from '@research-intelligence/shared';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { IngestionService } from '../ingestion/ingestion.service';
import { KnowledgeBasesService } from '../knowledge-bases/knowledge-bases.service';
import { STORAGE_PROVIDER, StorageProvider } from '../storage/storage.interface';
import { QdrantVectorService } from '../vector/qdrant-vector.service';
import { ListDocumentsQueryDto } from './dto/documents.dto';
import { validateUploadedFile } from './file-validation';

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);
  private readonly maxUploadBytes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledgeBasesService: KnowledgeBasesService,
    private readonly configService: ConfigService,
    private readonly ingestionService: IngestionService,
    private readonly vectorService: QdrantVectorService,
    @Inject(STORAGE_PROVIDER) private readonly storageProvider: StorageProvider,
  ) {
    const maxMb = this.configService.get<number>('MAX_UPLOAD_SIZE_MB', 25);
    this.maxUploadBytes = maxMb * 1024 * 1024;
  }

  private toSummaryDto(doc: Document): DocumentSummaryDto {
    return {
      id: doc.id,
      knowledgeBaseId: doc.knowledgeBaseId,
      title: doc.title,
      originalFileName: doc.originalFileName,
      fileType: doc.fileType as SupportedFileType,
      mimeType: doc.mimeType,
      fileSize: doc.fileSize,
      status: doc.status as DocumentStatus,
      author: doc.author,
      pageCount: doc.pageCount,
      chunkCount: doc.chunkCount,
      errorMessage: doc.errorMessage,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  private toChunkDto(chunk: Chunk): ChunkDto {
    return {
      id: chunk.id,
      documentId: chunk.documentId,
      chunkOrder: chunk.chunkOrder,
      text: chunk.text,
      pageNumber: chunk.pageNumber,
      sectionTitle: chunk.sectionTitle,
      charStart: chunk.charStart,
      charEnd: chunk.charEnd,
      tokenCount: chunk.tokenCount,
      embeddingModel: chunk.embeddingModel,
      embeddingVersion: chunk.embeddingVersion,
      createdAt: chunk.createdAt.toISOString(),
    };
  }

  private toJobDto(job: DocumentProcessingJob): DocumentProcessingJobDto {
    return {
      id: job.id,
      documentId: job.documentId,
      jobId: job.jobId,
      status: job.status,
      attempt: job.attempt,
      errorMessage: job.errorMessage,
      startedAt: job.startedAt ? job.startedAt.toISOString() : null,
      finishedAt: job.finishedAt ? job.finishedAt.toISOString() : null,
      createdAt: job.createdAt.toISOString(),
    };
  }

  private async findOwnedDocumentOrThrow(userId: string, documentId: string): Promise<Document> {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
    });

    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    if (doc.userId !== userId) {
      throw new ForbiddenException('You do not have access to this document');
    }

    return doc;
  }

  async uploadDocument(
    userId: string,
    knowledgeBaseId: string,
    file: Express.Multer.File | undefined,
    title?: string,
  ): Promise<DocumentSummaryDto> {
    await this.knowledgeBasesService.findOwnedById(userId, knowledgeBaseId);

    const validated = validateUploadedFile(file, this.maxUploadBytes);
    const storageKey = `users/${userId}/kbs/${knowledgeBaseId}/${crypto.randomUUID()}-${validated.safeOriginalName}`;

    const stored = await this.storageProvider.save(storageKey, file!.buffer);

    let created: Document;
    try {
      created = await this.prisma.document.create({
        data: {
          userId,
          knowledgeBaseId,
          title: title?.trim() || validated.defaultTitle,
          originalFileName: validated.safeOriginalName,
          fileType: validated.fileType,
          mimeType: validated.mimeType,
          fileSize: stored.size,
          storageKey: stored.storageKey,
          checksum: stored.checksum,
          status: DocumentStatus.Uploaded,
        },
      });
    } catch (error) {
      await this.storageProvider.delete(stored.storageKey);
      throw error;
    }

    try {
      await this.ingestionService.enqueueDocument(created.id);
      const refreshed = await this.prisma.document.findUnique({ where: { id: created.id } });
      return this.toSummaryDto(refreshed ?? created);
    } catch (error) {
      this.logger.warn(
        `Uploaded document ${created.id}, but failed to enqueue ingestion: ${(error as Error).message}`,
      );
      return this.toSummaryDto(created);
    }
  }

  async reprocessDocument(userId: string, documentId: string): Promise<DocumentSummaryDto> {
    const doc = await this.findOwnedDocumentOrThrow(userId, documentId);
    await this.ingestionService.enqueueDocument(doc.id);
    const refreshed = await this.prisma.document.findUnique({ where: { id: doc.id } });
    return this.toSummaryDto(refreshed ?? doc);
  }

  async listDocuments(
    userId: string,
    knowledgeBaseId: string,
    query: ListDocumentsQueryDto,
  ): Promise<PaginatedDocumentsDto> {
    await this.knowledgeBasesService.findOwnedById(userId, knowledgeBaseId);

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.DocumentWhereInput = {
      userId,
      knowledgeBaseId,
    };

    if (query.status) {
      where.status = query.status;
    }

    if (query.fileType) {
      where.fileType = query.fileType;
    }

    if (query.search && query.search.trim().length > 0) {
      const term = query.search.trim();
      where.OR = [
        { title: { contains: term, mode: 'insensitive' } },
        { originalFileName: { contains: term, mode: 'insensitive' } },
        { author: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [total, documents] = await Promise.all([
      this.prisma.document.count({ where }),
      this.prisma.document.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);

    return {
      items: documents.map((doc) => this.toSummaryDto(doc)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getDocumentDetails(userId: string, documentId: string): Promise<DocumentDetailDto> {
    const doc = await this.findOwnedDocumentOrThrow(userId, documentId);

    const [chunks, jobs] = await Promise.all([
      this.prisma.chunk.findMany({
        where: { documentId: doc.id, isActive: true },
        orderBy: { chunkOrder: 'asc' },
      }),
      this.prisma.documentProcessingJob.findMany({
        where: { documentId: doc.id },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    return {
      ...this.toSummaryDto(doc),
      extractedMetadata:
        doc.extractedMetadata && typeof doc.extractedMetadata === 'object'
          ? (doc.extractedMetadata as Record<string, unknown>)
          : null,
      extractedText: doc.extractedText,
      chunks: chunks.map((c) => this.toChunkDto(c)),
      jobs: jobs.map((j) => this.toJobDto(j)),
    };
  }

  async downloadOriginalFile(
    userId: string,
    documentId: string,
  ): Promise<{ buffer: Buffer; fileName: string; mimeType: string }> {
    const doc = await this.findOwnedDocumentOrThrow(userId, documentId);
    const buffer = await this.storageProvider.read(doc.storageKey);
    return {
      buffer,
      fileName: doc.originalFileName,
      mimeType: doc.mimeType,
    };
  }

  async deleteDocument(userId: string, documentId: string): Promise<{ deleted: true; id: string }> {
    const doc = await this.findOwnedDocumentOrThrow(userId, documentId);

    await this.prisma.document.update({
      where: { id: doc.id },
      data: { status: DocumentStatus.Deleting },
    });

    await this.vectorService.deleteByDocumentId(doc.id).catch((err) => {
      this.logger.warn(`Failed to delete vectors for document ${doc.id}: ${(err as Error).message}`);
    });
    await this.storageProvider.delete(doc.storageKey);
    await this.prisma.document.delete({ where: { id: doc.id } });

    return { deleted: true, id: doc.id };
  }
}
