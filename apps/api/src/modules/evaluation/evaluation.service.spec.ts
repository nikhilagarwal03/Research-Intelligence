import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { RetrievalMethod } from '@research-intelligence/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { KnowledgeBasesService } from '../knowledge-bases/knowledge-bases.service';
import { EmbeddingProvider } from '../providers/embedding.interface';
import { LlmProvider } from '../providers/llm.interface';
import { RerankerProvider } from '../providers/reranker.interface';
import { RetrievalService } from '../retrieval/retrieval.service';
import { EvaluationService } from './evaluation.service';
import { LlmEvaluatorService } from './llm-evaluator.service';

describe('EvaluationService', () => {
  let service: EvaluationService;
  let prisma: {
    evaluationDataset: { findUnique: jest.Mock };
    evaluationRun: { create: jest.Mock; update: jest.Mock; findMany: jest.Mock; findUnique: jest.Mock };
    evaluationResult: { create: jest.Mock };
  };
  let kbService: jest.Mocked<KnowledgeBasesService>;
  let retrievalService: jest.Mocked<RetrievalService>;
  let llmProvider: jest.Mocked<LlmProvider>;

  beforeEach(() => {
    prisma = {
      evaluationDataset: { findUnique: jest.fn() },
      evaluationRun: {
        create: jest.fn(async ({ data }) => ({ id: 'run-1', createdAt: new Date(), ...data })),
        update: jest.fn(async ({ data }) => ({
          id: 'run-1',
          knowledgeBaseId: 'kb-1',
          datasetId: 'ds-1',
          datasetName: 'Bench',
          datasetVersion: 'v1',
          datasetSize: 2,
          retrievalMethod: RetrievalMethod.BM25,
          topK: 3,
          embeddingModel: 'm1',
          rerankerModel: null,
          llmModel: 'llm-1',
          promptVersion: 'rag-v1',
          evaluatorModel: null,
          evaluatorPromptVersion: null,
          skippedCount: 0,
          createdAt: new Date(),
          ...data,
        })),
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      evaluationResult: {
        create: jest.fn(async ({ data }) => ({ id: `res-${Math.random()}`, createdAt: new Date(), ...data })),
      },
    };
    kbService = {
      findOwnedById: jest.fn().mockResolvedValue({ id: 'kb-1', userId: 'user-1' }),
    } as unknown as jest.Mocked<KnowledgeBasesService>;
    retrievalService = {
      retrieve: jest.fn(),
    } as unknown as jest.Mocked<RetrievalService>;
    llmProvider = {
      getModelInfo: jest.fn().mockReturnValue({ provider: 'openrouter', model: 'llm-1' }),
      complete: jest.fn(),
    };
    const embeddingProvider = {
      getModelInfo: jest.fn().mockReturnValue({ provider: 'openai', model: 'embed-1', version: 'v1' }),
      embedTexts: jest.fn(),
    } as unknown as jest.Mocked<EmbeddingProvider>;
    const rerankerProvider = {
      getRerankerInfo: jest.fn().mockReturnValue({ provider: 'llm', model: 'llm-1', version: 'v1' }),
      rerank: jest.fn(),
    } as unknown as jest.Mocked<RerankerProvider>;

    service = new EvaluationService(
      prisma as unknown as PrismaService,
      kbService,
      retrievalService,
      new LlmEvaluatorService(llmProvider),
      embeddingProvider,
      llmProvider,
      rerankerProvider,
    );
  });

  it('runs a benchmark and marks model-assisted metrics as not_evaluated when disabled', async () => {
    prisma.evaluationDataset.findUnique.mockResolvedValue({
      id: 'ds-1',
      userId: 'user-1',
      knowledgeBaseId: 'kb-1',
      name: 'Bench',
      version: 'v1',
      description: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      cases: [
        {
          id: 'case-1',
          datasetId: 'ds-1',
          question: 'What is X?',
          questionType: 'factual',
          expectedAnswer: 'X is 42',
          relevantDocumentIds: ['d1'],
          relevantChunkIds: ['c1'],
          expectedCitations: [],
          shouldAbstain: false,
          reviewerNotes: null,
          createdAt: new Date(),
        },
        {
          id: 'case-2',
          datasetId: 'ds-1',
          question: 'Unanswerable?',
          questionType: 'unanswerable',
          expectedAnswer: null,
          relevantDocumentIds: [],
          relevantChunkIds: [],
          expectedCitations: [],
          shouldAbstain: true,
          reviewerNotes: null,
          createdAt: new Date(),
        },
      ],
    });

    retrievalService.retrieve
      .mockResolvedValueOnce({
        method: RetrievalMethod.BM25,
        rerankedResults: null,
        retrievalSettings: { topK: 3 },
        queryEmbeddingMs: null,
        searchMs: 5,
        rerankingMs: null,
        chunks: [
          {
            chunkId: 'c1',
            documentId: 'd1',
            documentTitle: 'Doc 1',
            chunkOrder: 0,
            text: 'X is 42.',
            pageNumber: 1,
            sectionTitle: null,
            score: 1.5,
            scoreType: 'bm25',
          },
        ],
      })
      .mockResolvedValueOnce({
        method: RetrievalMethod.BM25,
        rerankedResults: null,
        retrievalSettings: { topK: 3 },
        queryEmbeddingMs: null,
        searchMs: 4,
        rerankingMs: null,
        chunks: [],
      });

    llmProvider.complete.mockResolvedValueOnce({
      content: 'X is 42 [C1].',
      model: 'llm-1',
      inputTokens: 50,
      outputTokens: 10,
      totalTokens: 60,
    });

    const run = await service.runBenchmark('user-1', {
      datasetId: 'ds-1',
      retrievalMethod: RetrievalMethod.BM25,
      topK: 3,
      runModelEvaluators: false,
    });

    expect(run.status).toBe('Completed');
    expect(run.summaryMetrics.mrr.value).toBe(1);
    expect(run.summaryMetrics.faithfulness.status).toBe('not_evaluated');
    expect(run.summaryMetrics.abstentionRecall.value).toBe(1);
  });

  it('rejects comparing runs from different dataset versions', async () => {
    prisma.evaluationRun.findMany.mockResolvedValue([
      { id: 'r1', userId: 'user-1', datasetName: 'Bench', datasetVersion: 'v1' },
      { id: 'r2', userId: 'user-1', datasetName: 'Bench', datasetVersion: 'v2' },
    ]);

    await expect(service.compareRuns('user-1', ['r1', 'r2'])).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('blocks another user from viewing an evaluation run', async () => {
    prisma.evaluationRun.findUnique.mockResolvedValue({
      id: 'r1',
      userId: 'user-1',
      results: [],
    });

    await expect(service.getRunDetails('user-2', 'r1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
