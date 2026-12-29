import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EvaluationCase, EvaluationDataset, EvaluationResult, EvaluationRun } from '@prisma/client';
import {
  CitationDto,
  EvaluationCaseDto,
  EvaluationDatasetDetailDto,
  EvaluationDatasetDto,
  EvaluationOperationalSummaryDto,
  EvaluationResultDto,
  EvaluationRunDetailDto,
  EvaluationRunDto,
  EvaluationRunSummaryMetricsDto,
  MetricScoreDto,
  QuestionType,
  RetrievalMethod,
  RetrievedChunkDto,
  StageTimingsDto,
  TokenUsageDto,
} from '@research-intelligence/shared';
import { PrismaService } from '../../prisma/prisma.service';
import {
  buildRagContextBlock,
  buildRagSystemPrompt,
  parseRagAnswer,
  RAG_PROMPT_VERSION,
} from '../chat/rag-prompt';
import { KnowledgeBasesService } from '../knowledge-bases/knowledge-bases.service';
import { EMBEDDING_PROVIDER, EmbeddingProvider } from '../providers/embedding.interface';
import { LLM_PROVIDER, LlmProvider } from '../providers/llm.interface';
import { RERANKER_PROVIDER, RerankerProvider } from '../providers/reranker.interface';
import { RetrievalService } from '../retrieval/retrieval.service';
import { CreateEvaluationDatasetDto, StartEvaluationRunDto } from './dto/evaluation.dto';
import { LlmEvaluatorService } from './llm-evaluator.service';
import {
  computeAbstentionQuality,
  computeAveragePrecision,
  computeCitationMetrics,
  computeContextRecall,
  computePrecisionAtK,
  computeReciprocalRank,
  makeMetric,
  meanNullable,
  notEvaluatedMetric,
  selectRetrievalIdentifiers,
} from './metrics-calculator';

@Injectable()
export class EvaluationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledgeBasesService: KnowledgeBasesService,
    private readonly retrievalService: RetrievalService,
    private readonly llmEvaluator: LlmEvaluatorService,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddingProvider: EmbeddingProvider,
    @Inject(LLM_PROVIDER) private readonly llmProvider: LlmProvider,
    @Inject(RERANKER_PROVIDER) private readonly rerankerProvider: RerankerProvider,
  ) {}

  private toCaseDto(row: EvaluationCase): EvaluationCaseDto {
    return {
      id: row.id,
      datasetId: row.datasetId,
      question: row.question,
      questionType: row.questionType as QuestionType,
      expectedAnswer: row.expectedAnswer,
      relevantDocumentIds: (row.relevantDocumentIds ?? []) as string[],
      relevantChunkIds: (row.relevantChunkIds ?? []) as string[],
      expectedCitations: (row.expectedCitations ?? []) as string[],
      shouldAbstain: row.shouldAbstain,
      reviewerNotes: row.reviewerNotes,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private toDatasetDto(ds: EvaluationDataset, caseCount: number): EvaluationDatasetDto {
    return {
      id: ds.id,
      knowledgeBaseId: ds.knowledgeBaseId,
      name: ds.name,
      version: ds.version,
      description: ds.description,
      caseCount,
      createdAt: ds.createdAt.toISOString(),
      updatedAt: ds.updatedAt.toISOString(),
    };
  }

  private toRunDto(run: EvaluationRun): EvaluationRunDto {
    return {
      id: run.id,
      knowledgeBaseId: run.knowledgeBaseId,
      datasetId: run.datasetId,
      datasetName: run.datasetName,
      datasetVersion: run.datasetVersion,
      datasetSize: run.datasetSize,
      retrievalMethod: run.retrievalMethod as RetrievalMethod,
      topK: run.topK,
      embeddingModel: run.embeddingModel,
      rerankerModel: run.rerankerModel,
      llmModel: run.llmModel,
      promptVersion: run.promptVersion,
      evaluatorModel: run.evaluatorModel,
      evaluatorPromptVersion: run.evaluatorPromptVersion,
      status: run.status as EvaluationRunDto['status'],
      summaryMetrics: run.summaryMetrics as unknown as EvaluationRunSummaryMetricsDto,
      operationalSummary: run.operationalSummary as unknown as EvaluationOperationalSummaryDto,
      errorCount: run.errorCount,
      skippedCount: run.skippedCount,
      durationMs: run.durationMs,
      createdAt: run.createdAt.toISOString(),
    };
  }

  private toResultDto(row: EvaluationResult): EvaluationResultDto {
    const chunks = (row.retrievedChunks ?? []) as unknown as RetrievedChunkDto[];
    return {
      id: row.id,
      runId: row.runId,
      caseId: row.caseId,
      question: row.question,
      shouldAbstain: row.shouldAbstain,
      abstained: row.abstained,
      generatedAnswer: row.generatedAnswer,
      retrievedChunkCount: chunks.length,
      retrievedChunks: chunks,
      citations: (row.citations ?? []) as unknown as CitationDto[],
      retrievalMetrics: (row.retrievalMetrics ?? {}) as unknown as Record<string, MetricScoreDto>,
      answerMetrics: (row.answerMetrics ?? {}) as unknown as Record<string, MetricScoreDto>,
      citationMetrics: (row.citationMetrics ?? {}) as unknown as Record<string, MetricScoreDto>,
      timings: (row.timings ?? null) as unknown as StageTimingsDto | null,
      tokenUsage: (row.tokenUsage ?? null) as unknown as TokenUsageDto | null,
      rawEvaluatorOutput: (row.rawEvaluatorOutput ?? null) as Record<string, unknown> | null,
      errorMessage: row.errorMessage,
      skipped: row.skipped,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async createDataset(
    userId: string,
    dto: CreateEvaluationDatasetDto,
  ): Promise<EvaluationDatasetDetailDto> {
    await this.knowledgeBasesService.findOwnedById(userId, dto.knowledgeBaseId);

    const created = await this.prisma.$transaction(async (tx) => {
      const ds = await tx.evaluationDataset.create({
        data: {
          userId,
          knowledgeBaseId: dto.knowledgeBaseId,
          name: dto.name.trim(),
          version: dto.version.trim(),
          description: dto.description?.trim() || null,
        },
      });

      const cases: EvaluationCase[] = [];
      for (const item of dto.cases) {
        const c = await tx.evaluationCase.create({
          data: {
            datasetId: ds.id,
            question: item.question.trim(),
            questionType: item.questionType,
            expectedAnswer: item.expectedAnswer?.trim() || null,
            relevantDocumentIds: (item.relevantDocumentIds ?? []) as unknown as object,
            relevantChunkIds: (item.relevantChunkIds ?? []) as unknown as object,
            expectedCitations: (item.expectedCitations ?? []) as unknown as object,
            shouldAbstain: item.shouldAbstain,
            reviewerNotes: item.reviewerNotes?.trim() || null,
          },
        });
        cases.push(c);
      }

      return { ds, cases };
    });

    return {
      ...this.toDatasetDto(created.ds, created.cases.length),
      cases: created.cases.map((c) => this.toCaseDto(c)),
    };
  }

  async listDatasets(userId: string): Promise<EvaluationDatasetDto[]> {
    const datasets = await this.prisma.evaluationDataset.findMany({
      where: { userId },
      include: { _count: { select: { cases: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return datasets.map((ds) => this.toDatasetDto(ds, ds._count.cases));
  }

  async getDatasetDetails(userId: string, datasetId: string): Promise<EvaluationDatasetDetailDto> {
    const ds = await this.prisma.evaluationDataset.findUnique({
      where: { id: datasetId },
      include: { cases: { orderBy: { createdAt: 'asc' } } },
    });

    if (!ds) {
      throw new NotFoundException('Evaluation dataset not found');
    }
    if (ds.userId !== userId) {
      throw new ForbiddenException('You do not have access to this evaluation dataset');
    }

    return {
      ...this.toDatasetDto(ds, ds.cases.length),
      cases: ds.cases.map((c) => this.toCaseDto(c)),
    };
  }

  async runBenchmark(userId: string, dto: StartEvaluationRunDto): Promise<EvaluationRunDetailDto> {
    const runStart = Date.now();
    const dataset = await this.getDatasetDetails(userId, dto.datasetId);
    const topK = dto.topK ?? 6;
    const runModelEval = dto.runModelEvaluators ?? false;

    const embedInfo = this.embeddingProvider.getModelInfo();
    const llmInfo = this.llmProvider.getModelInfo();
    const rerankerInfo =
      dto.retrievalMethod === RetrievalMethod.HybridRerank
        ? `${this.rerankerProvider.getRerankerInfo().provider}:${this.rerankerProvider.getRerankerInfo().model}`
        : null;
    const evaluatorInfo = runModelEval ? this.llmEvaluator.getEvaluatorInfo() : null;

    const emptySummary = {} as EvaluationRunSummaryMetricsDto;
    const emptyOps = {} as EvaluationOperationalSummaryDto;

    const run = await this.prisma.evaluationRun.create({
      data: {
        userId,
        knowledgeBaseId: dataset.knowledgeBaseId,
        datasetId: dataset.id,
        datasetName: dataset.name,
        datasetVersion: dataset.version,
        datasetSize: dataset.cases.length,
        retrievalMethod: dto.retrievalMethod,
        topK,
        embeddingModel: embedInfo.model,
        rerankerModel: rerankerInfo,
        llmModel: llmInfo.model,
        promptVersion: RAG_PROMPT_VERSION,
        evaluatorModel: evaluatorInfo?.model ?? null,
        evaluatorPromptVersion: evaluatorInfo?.promptVersion ?? null,
        status: 'Running',
        summaryMetrics: emptySummary as unknown as object,
        operationalSummary: emptyOps as unknown as object,
      },
    });

    const results: EvaluationResult[] = [];
    let errorCount = 0;

    const precisionValues: Array<number | null> = [];
    const contextPrecisionValues: Array<number | null> = [];
    const contextRecallValues: Array<number | null> = [];
    const rrValues: Array<number | null> = [];
    const apValues: Array<number | null> = [];
    const citPrecisionValues: Array<number | null> = [];
    const citRecallValues: Array<number | null> = [];
    const faithValues: Array<number | null> = [];
    const relValues: Array<number | null> = [];
    const abstentionCases: Array<{ shouldAbstain: boolean; abstained: boolean }> = [];

    const embedMsList: Array<number | null> = [];
    const searchMsList: Array<number | null> = [];
    const rerankMsList: Array<number | null> = [];
    const contextMsList: Array<number | null> = [];
    const llmMsList: Array<number | null> = [];
    const totalMsList: number[] = [];
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let hasTokens = false;

    for (const testCase of dataset.cases) {
      const caseStart = Date.now();
      try {
        const retrieval = await this.retrievalService.retrieve({
          userId,
          knowledgeBaseId: dataset.knowledgeBaseId,
          query: testCase.question,
          topK,
          method: dto.retrievalMethod,
        });

        const contextStart = Date.now();
        const selectedChunks = retrieval.chunks.slice(0, topK);
        const contextBlock = buildRagContextBlock(selectedChunks);
        const contextAssemblyMs = Date.now() - contextStart;

        let answer = '';
        let abstained = false;
        let citations: CitationDto[] = [];
        let llmGenerationMs: number | null = null;
        let tokenUsage: TokenUsageDto | null = null;

        if (selectedChunks.length === 0) {
          abstained = true;
          answer = 'Insufficient evidence in knowledge base.';
        } else {
          const llmStart = Date.now();
          const completion = await this.llmProvider.complete([
            { role: 'system', content: buildRagSystemPrompt() },
            {
              role: 'user',
              content: `Context passages:\n\n${contextBlock}\n\nQuestion: ${testCase.question}`,
            },
          ]);
          llmGenerationMs = Date.now() - llmStart;
          tokenUsage = {
            inputTokens: completion.inputTokens,
            outputTokens: completion.outputTokens,
            totalTokens: completion.totalTokens,
          };
          if (completion.inputTokens !== null) {
            totalInputTokens += completion.inputTokens;
            hasTokens = true;
          }
          if (completion.outputTokens !== null) {
            totalOutputTokens += completion.outputTokens;
            hasTokens = true;
          }

          const parsed = parseRagAnswer(completion.content, selectedChunks);
          answer = parsed.answer;
          abstained = parsed.abstained;
          citations = parsed.citations;
        }

        const timings: StageTimingsDto = {
          queryEmbeddingMs: retrieval.queryEmbeddingMs,
          searchMs: retrieval.searchMs,
          rerankingMs: retrieval.rerankingMs,
          contextAssemblyMs,
          llmGenerationMs,
          totalMs: Date.now() - caseStart,
        };

        embedMsList.push(timings.queryEmbeddingMs);
        searchMsList.push(timings.searchMs);
        rerankMsList.push(timings.rerankingMs);
        contextMsList.push(timings.contextAssemblyMs);
        llmMsList.push(timings.llmGenerationMs);
        totalMsList.push(timings.totalMs);

        const { retrievedIds, relevantIds } = selectRetrievalIdentifiers(
          selectedChunks,
          testCase.relevantChunkIds,
          testCase.relevantDocumentIds,
        );

        const pAtK = computePrecisionAtK(retrievedIds, relevantIds, topK);
        const rr = computeReciprocalRank(retrievedIds, relevantIds);
        const ap = computeAveragePrecision(retrievedIds, relevantIds);
        const ctxRecall = computeContextRecall(retrievedIds, relevantIds);

        precisionValues.push(pAtK);
        contextPrecisionValues.push(ap);
        contextRecallValues.push(ctxRecall);
        rrValues.push(rr);
        apValues.push(ap);

        const citMetrics = computeCitationMetrics({
          citations,
          relevantDocumentIds: testCase.relevantDocumentIds,
          relevantChunkIds: testCase.relevantChunkIds,
          expectedCitations: testCase.expectedCitations,
        });
        citPrecisionValues.push(citMetrics.precision);
        citRecallValues.push(citMetrics.recall);

        abstentionCases.push({ shouldAbstain: testCase.shouldAbstain, abstained });

        let faithMetric = notEvaluatedMetric('model_assisted');
        let relMetric = notEvaluatedMetric('model_assisted');
        let rawEvaluatorOutput: Record<string, unknown> | null = null;

        if (runModelEval) {
          const evalOut = await this.llmEvaluator.evaluateAnswer({
            question: testCase.question,
            contextText: contextBlock,
            answer,
          });
          faithMetric = evalOut.faithfulness;
          relMetric = evalOut.answerRelevance;
          rawEvaluatorOutput = evalOut.rawOutput;
          faithValues.push(faithMetric.value);
          relValues.push(relMetric.value);
        }

        const saved = await this.prisma.evaluationResult.create({
          data: {
            runId: run.id,
            caseId: testCase.id,
            question: testCase.question,
            shouldAbstain: testCase.shouldAbstain,
            abstained,
            generatedAnswer: answer,
            retrievedChunks: selectedChunks as unknown as object,
            citations: citations as unknown as object,
            retrievalMetrics: {
              precisionAtK: makeMetric(pAtK),
              contextPrecision: makeMetric(ap),
              contextRecall: makeMetric(ctxRecall),
              reciprocalRank: makeMetric(rr),
              averagePrecision: makeMetric(ap),
            } as unknown as object,
            answerMetrics: {
              faithfulness: faithMetric,
              answerRelevance: relMetric,
            } as unknown as object,
            citationMetrics: {
              citationPrecision: makeMetric(citMetrics.precision),
              citationRecall: makeMetric(citMetrics.recall),
            } as unknown as object,
            timings: timings as unknown as object,
            tokenUsage: tokenUsage ? (tokenUsage as unknown as object) : undefined,
            rawEvaluatorOutput: rawEvaluatorOutput ? (rawEvaluatorOutput as object) : undefined,
            skipped: false,
          },
        });
        results.push(saved);
      } catch (error) {
        errorCount += 1;
        const saved = await this.prisma.evaluationResult.create({
          data: {
            runId: run.id,
            caseId: testCase.id,
            question: testCase.question,
            shouldAbstain: testCase.shouldAbstain,
            abstained: false,
            retrievedChunks: [] as unknown as object,
            citations: [] as unknown as object,
            retrievalMetrics: {} as unknown as object,
            answerMetrics: {} as unknown as object,
            citationMetrics: {} as unknown as object,
            errorMessage: error instanceof Error ? error.message : 'Case evaluation failed',
            skipped: false,
          },
        });
        results.push(saved);
      }
    }

    const abstention = computeAbstentionQuality(abstentionCases);

    const summaryMetrics: EvaluationRunSummaryMetricsDto = {
      precisionAtK: makeMetric(meanNullable(precisionValues)),
      contextPrecision: makeMetric(meanNullable(contextPrecisionValues)),
      contextRecall: makeMetric(meanNullable(contextRecallValues)),
      mrr: makeMetric(meanNullable(rrValues)),
      map: makeMetric(meanNullable(apValues)),
      faithfulness: runModelEval
        ? makeMetric(
            meanNullable(faithValues),
            'model_assisted',
            evaluatorInfo?.model ?? null,
            evaluatorInfo?.promptVersion ?? null,
          )
        : notEvaluatedMetric('model_assisted'),
      answerRelevance: runModelEval
        ? makeMetric(
            meanNullable(relValues),
            'model_assisted',
            evaluatorInfo?.model ?? null,
            evaluatorInfo?.promptVersion ?? null,
          )
        : notEvaluatedMetric('model_assisted'),
      abstentionPrecision: makeMetric(abstention.abstentionPrecision),
      abstentionRecall: makeMetric(abstention.abstentionRecall),
      answerCoverage: makeMetric(abstention.answerCoverage),
      citationPrecision: makeMetric(meanNullable(citPrecisionValues)),
      citationRecall: makeMetric(meanNullable(citRecallValues)),
    };

    const operationalSummary: EvaluationOperationalSummaryDto = {
      avgQueryEmbeddingMs: meanNullable(embedMsList),
      avgSearchMs: meanNullable(searchMsList),
      avgRerankingMs: meanNullable(rerankMsList),
      avgContextAssemblyMs: meanNullable(contextMsList),
      avgLlmGenerationMs: meanNullable(llmMsList),
      avgTotalMs: meanNullable(totalMsList) ?? 0,
      totalInputTokens: hasTokens ? totalInputTokens : null,
      totalOutputTokens: hasTokens ? totalOutputTokens : null,
    };

    const updatedRun = await this.prisma.evaluationRun.update({
      where: { id: run.id },
      data: {
        status: errorCount === dataset.cases.length ? 'Failed' : 'Completed',
        summaryMetrics: summaryMetrics as unknown as object,
        operationalSummary: operationalSummary as unknown as object,
        errorCount,
        durationMs: Date.now() - runStart,
      },
    });

    return {
      ...this.toRunDto(updatedRun),
      results: results.map((r) => this.toResultDto(r)),
    };
  }

  async listRuns(userId: string, datasetId?: string): Promise<EvaluationRunDto[]> {
    const runs = await this.prisma.evaluationRun.findMany({
      where: {
        userId,
        ...(datasetId ? { datasetId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });

    return runs.map((r) => this.toRunDto(r));
  }

  async getRunDetails(userId: string, runId: string): Promise<EvaluationRunDetailDto> {
    const run = await this.prisma.evaluationRun.findUnique({
      where: { id: runId },
      include: { results: { orderBy: { createdAt: 'asc' } } },
    });

    if (!run) {
      throw new NotFoundException('Evaluation run not found');
    }
    if (run.userId !== userId) {
      throw new ForbiddenException('You do not have access to this evaluation run');
    }

    return {
      ...this.toRunDto(run),
      results: run.results.map((r) => this.toResultDto(r)),
    };
  }

  async compareRuns(userId: string, runIds: string[]): Promise<EvaluationRunDto[]> {
    if (runIds.length < 2) {
      throw new BadRequestException('Select at least two runs to compare');
    }

    const runs = await this.prisma.evaluationRun.findMany({
      where: { id: { in: runIds } },
    });

    if (runs.length !== runIds.length) {
      throw new NotFoundException('One or more evaluation runs not found');
    }

    for (const run of runs) {
      if (run.userId !== userId) {
        throw new ForbiddenException('You do not have access to one or more evaluation runs');
      }
    }

    const base = runs[0];
    const sameDataset = runs.every(
      (r) => r.datasetName === base.datasetName && r.datasetVersion === base.datasetVersion,
    );

    if (!sameDataset) {
      throw new BadRequestException(
        'Only runs using the same benchmark dataset name and version can be compared',
      );
    }

    return runs.map((r) => this.toRunDto(r));
  }
}
