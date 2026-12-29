import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, QueryTrace } from '@prisma/client';
import {
  CitationDto,
  PaginatedTracesDto,
  QueryTraceDto,
  RerankedChunkDto,
  RetrievalMethod,
  RetrievedChunkDto,
  StageTimingsDto,
  TokenUsageDto,
} from '@research-intelligence/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { KnowledgeBasesService } from '../knowledge-bases/knowledge-bases.service';

@Injectable()
export class TracesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledgeBasesService: KnowledgeBasesService,
  ) {}

  toDto(trace: QueryTrace): QueryTraceDto {
    const settings = (trace.retrievalSettings ?? {}) as Record<string, unknown>;
    return {
      id: trace.id,
      knowledgeBaseId: trace.knowledgeBaseId,
      conversationId: trace.conversationId,
      originalQuestion: trace.originalQuestion,
      processedQuery: trace.processedQuery,
      retrievalMethod: trace.retrievalMethod as RetrievalMethod,
      topK: typeof settings.topK === 'number' ? settings.topK : 6,
      retrievalSettings: settings,
      retrievedChunks: (trace.retrievedChunks ?? []) as unknown as RetrievedChunkDto[],
      rerankedResults: Array.isArray(trace.rerankedResults)
        ? (trace.rerankedResults as unknown as RerankedChunkDto[])
        : null,
      finalContextChunkIds: (trace.finalContextChunkIds ?? []) as unknown as string[],
      modelName: trace.modelName,
      promptVersion: trace.promptVersion,
      answer: trace.answer,
      abstained: trace.abstained,
      citations: (trace.citations ?? []) as unknown as CitationDto[],
      timings: trace.timings as unknown as StageTimingsDto,
      tokenUsage: (trace.tokenUsage ?? null) as unknown as TokenUsageDto | null,
      errors: Array.isArray(trace.errors) ? (trace.errors as string[]) : [],
      createdAt: trace.createdAt.toISOString(),
    };
  }

  async listForUser(
    userId: string,
    params: { knowledgeBaseId?: string; page?: number; pageSize?: number } = {},
  ): Promise<PaginatedTracesDto> {
    if (params.knowledgeBaseId) {
      await this.knowledgeBasesService.findOwnedById(userId, params.knowledgeBaseId);
    }

    const page = params.page ?? 1;
    const pageSize = params.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.QueryTraceWhereInput = {
      userId,
      ...(params.knowledgeBaseId ? { knowledgeBaseId: params.knowledgeBaseId } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.queryTrace.count({ where }),
      this.prisma.queryTrace.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);

    return {
      items: rows.map((row) => this.toDto(row)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getById(userId: string, traceId: string): Promise<QueryTraceDto> {
    const trace = await this.prisma.queryTrace.findUnique({
      where: { id: traceId },
    });

    if (!trace) {
      throw new NotFoundException('Query trace not found');
    }

    if (trace.userId !== userId) {
      throw new ForbiddenException('You do not have access to this query trace');
    }

    return this.toDto(trace);
  }
}
