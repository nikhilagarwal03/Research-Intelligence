import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { DocumentStatus, SupportedFileType } from '@research-intelligence/shared';
import { Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { EMBEDDING_PROVIDER, EmbeddingProvider } from '../providers/embedding.interface';
import { STORAGE_PROVIDER, StorageProvider } from '../storage/storage.interface';
import { QdrantVectorService } from '../vector/qdrant-vector.service';
import { ChunkerService } from './chunker.service';
import { DocumentParserService } from './document-parser.service';

export const INGESTION_QUEUE = 'document-ingestion';

export interface IngestionJobPayload {
  documentId: string;
  jobRecordId: string;
}

@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly parser: DocumentParserService,
    private readonly chunker: ChunkerService,
    private readonly vectorService: QdrantVectorService,
    @Inject(STORAGE_PROVIDER) private readonly storageProvider: StorageProvider,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddingProvider: EmbeddingProvider,
    @InjectQueue(INGESTION_QUEUE) private readonly queue: Queue<IngestionJobPayload>,
  ) {}

  async enqueueDocument(documentId: string): Promise<string> {
    const jobRecord = await this.prisma.documentProcessingJob.create({
      data: {
        documentId,
        status: DocumentStatus.Queued,
        attempt: 1,
      },
    });

    await this.prisma.document.update({
      where: { id: documentId },
      data: {
        status: DocumentStatus.Queued,
        errorMessage: null,
      },
    });

    const job = await this.queue.add(
      'process-document',
      {
        documentId,
        jobRecordId: jobRecord.id,
      },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: true,
        removeOnFail: false,
      },
    );

    const bullJobId = job.id ? String(job.id) : null;
    if (bullJobId) {
      await this.prisma.documentProcessingJob.update({
        where: { id: jobRecord.id },
        data: { jobId: bullJobId },
      });
    }

    return jobRecord.id;
  }

  async processDocument(
    documentId: string,
    jobRecordId: string,
    attemptNumber = 1,
  ): Promise<void> {
    const startedAt = new Date();

    await this.prisma.documentProcessingJob.update({
      where: { id: jobRecordId },
      data: {
        status: DocumentStatus.Processing,
        attempt: attemptNumber,
        startedAt,
        errorMessage: null,
      },
    });

    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
    });

    if (!doc || doc.status === DocumentStatus.Deleting) {
      return;
    }

    await this.prisma.document.update({
      where: { id: documentId },
      data: {
        status: DocumentStatus.Processing,
        errorMessage: null,
      },
    });

    const nextVersion = doc.activeVersion + 1;

    try {
      const buffer = await this.storageProvider.read(doc.storageKey);
      const parsed = await this.parser.parse(doc.fileType as SupportedFileType, buffer);
      const chunkDrafts = this.chunker.chunkSegments(parsed.segments);

      if (chunkDrafts.length === 0) {
        throw new Error('Document produced zero chunks after text extraction.');
      }

      const embeddingResult = await this.embeddingProvider.embedTexts(
        chunkDrafts.map((c) => c.text),
      );

      if (embeddingResult.vectors.length !== chunkDrafts.length) {
        throw new Error('Embedding count mismatch while indexing document.');
      }

      // Clean up any leftover inactive chunks for nextVersion from a previous failed attempt
      await this.prisma.chunk.deleteMany({
        where: {
          documentId: doc.id,
          documentVersion: nextVersion,
        },
      });

      const createdChunks = await this.prisma.$transaction(async (tx) => {
        const rows = [];
        for (const draft of chunkDrafts) {
          const row = await tx.chunk.create({
            data: {
              userId: doc.userId,
              knowledgeBaseId: doc.knowledgeBaseId,
              documentId: doc.id,
              documentVersion: nextVersion,
              isActive: false,
              chunkOrder: draft.chunkOrder,
              text: draft.text,
              pageNumber: draft.pageNumber,
              sectionTitle: draft.sectionTitle,
              charStart: draft.charStart,
              charEnd: draft.charEnd,
              tokenCount: draft.tokenCount,
              embeddingModel: embeddingResult.model,
              embeddingVersion: embeddingResult.version,
            },
          });
          rows.push(row);
        }
        return rows;
      });

      await this.vectorService.upsertChunks(
        embeddingResult.dimensions,
        createdChunks.map((chunk, index) => ({
          id: chunk.id,
          vector: embeddingResult.vectors[index],
          payload: {
            chunkId: chunk.id,
            userId: chunk.userId,
            knowledgeBaseId: chunk.knowledgeBaseId,
            documentId: chunk.documentId,
            documentVersion: chunk.documentVersion,
            isActive: true,
            pageNumber: chunk.pageNumber,
            sectionTitle: chunk.sectionTitle,
          },
        })),
      );

      await this.prisma.$transaction(async (tx) => {
        await tx.chunk.updateMany({
          where: {
            documentId: doc.id,
            documentVersion: { not: nextVersion },
          },
          data: { isActive: false },
        });

        await tx.chunk.updateMany({
          where: {
            documentId: doc.id,
            documentVersion: nextVersion,
          },
          data: { isActive: true },
        });

        await tx.document.update({
          where: { id: doc.id },
          data: {
            status: DocumentStatus.Indexed,
            activeVersion: nextVersion,
            chunkCount: createdChunks.length,
            pageCount: parsed.pageCount,
            author: parsed.author ?? doc.author,
            extractedMetadata: parsed.metadata as object,
            extractedText: parsed.fullText,
            errorMessage: null,
          },
        });

        await tx.documentProcessingJob.update({
          where: { id: jobRecordId },
          data: {
            status: DocumentStatus.Indexed,
            finishedAt: new Date(),
            errorMessage: null,
          },
        });
      });

      // Best-effort cleanup of old version vectors and inactive DB chunks
      await this.vectorService.deleteByDocumentId(doc.id, doc.activeVersion).catch((err) => {
        this.logger.warn(`Failed to clean up old vectors for ${doc.id}: ${(err as Error).message}`);
      });

      await this.prisma.chunk.deleteMany({
        where: {
          documentId: doc.id,
          isActive: false,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown ingestion failure';
      this.logger.error(`Ingestion failed for document ${doc.id}: ${message}`);

      await this.vectorService.deleteByDocumentId(doc.id, nextVersion).catch(() => undefined);
      await this.prisma.chunk.deleteMany({
        where: {
          documentId: doc.id,
          documentVersion: nextVersion,
        },
      });

      await this.prisma.document.update({
        where: { id: doc.id },
        data: {
          status: DocumentStatus.Failed,
          errorMessage: message,
        },
      });

      await this.prisma.documentProcessingJob.update({
        where: { id: jobRecordId },
        data: {
          status: DocumentStatus.Failed,
          finishedAt: new Date(),
          errorMessage: message,
        },
      });

      throw error;
    }
  }
}
