export interface UserDto {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface KnowledgeBaseDto {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponseDto {
  accessToken: string;
  user: UserDto;
}

export enum DocumentStatus {
  Uploaded = 'Uploaded',
  Queued = 'Queued',
  Processing = 'Processing',
  Indexed = 'Indexed',
  Failed = 'Failed',
  Deleting = 'Deleting',
}

export enum SupportedFileType {
  PDF = 'pdf',
  DOCX = 'docx',
  MARKDOWN = 'md',
  TXT = 'txt',
}

export interface DocumentSummaryDto {
  id: string;
  knowledgeBaseId: string;
  title: string;
  originalFileName: string;
  fileType: SupportedFileType;
  mimeType: string;
  fileSize: number;
  status: DocumentStatus;
  author: string | null;
  pageCount: number | null;
  chunkCount: number;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChunkDto {
  id: string;
  documentId: string;
  chunkOrder: number;
  text: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  charStart: number | null;
  charEnd: number | null;
  tokenCount: number | null;
  embeddingModel: string;
  embeddingVersion: string;
  createdAt: string;
}

export interface DocumentProcessingJobDto {
  id: string;
  documentId: string;
  jobId: string | null;
  status: string;
  attempt: number;
  errorMessage: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export interface DocumentDetailDto extends DocumentSummaryDto {
  extractedMetadata: Record<string, unknown> | null;
  extractedText: string | null;
  chunks: ChunkDto[];
  jobs: DocumentProcessingJobDto[];
}

export interface PaginatedDocumentsDto {
  items: DocumentSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export enum RetrievalMethod {
  BM25 = 'bm25',
  Dense = 'dense',
  Hybrid = 'hybrid',
  HybridRerank = 'hybrid_rerank',
}

export interface CitationDto {
  citationKey: string;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  excerpt: string;
}

export interface RetrievedChunkDto {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  chunkOrder: number;
  text: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  score: number;
  scoreType: 'cosine_similarity' | 'bm25' | 'rrf' | 'rerank';
}

export interface StageTimingsDto {
  queryEmbeddingMs: number | null;
  searchMs: number | null;
  rerankingMs: number | null;
  contextAssemblyMs: number | null;
  llmGenerationMs: number | null;
  totalMs: number;
}

export interface TokenUsageDto {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export interface RerankedChunkDto {
  chunkId: string;
  originalRank: number;
  newRank: number;
  rerankScore: number;
}

export interface QueryTraceDto {
  id: string;
  knowledgeBaseId: string;
  conversationId: string;
  originalQuestion: string;
  processedQuery: string | null;
  retrievalMethod: RetrievalMethod;
  topK: number;
  retrievalSettings: Record<string, unknown>;
  retrievedChunks: RetrievedChunkDto[];
  rerankedResults: RerankedChunkDto[] | null;
  finalContextChunkIds: string[];
  modelName: string;
  promptVersion: string;
  answer: string;
  abstained: boolean;
  citations: CitationDto[];
  timings: StageTimingsDto;
  tokenUsage: TokenUsageDto | null;
  errors: string[];
  createdAt: string;
}

export interface PaginatedTracesDto {
  items: QueryTraceDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  abstained?: boolean;
  citations: CitationDto[];
  queryTraceId: string | null;
  createdAt: string;
}

export interface ConversationDto {
  id: string;
  knowledgeBaseId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationDetailDto extends ConversationDto {
  messages: MessageDto[];
}

export interface AskQuestionResponseDto {
  userMessage: MessageDto;
  assistantMessage: MessageDto;
  trace: QueryTraceDto;
}

export interface HealthStatusDto {
  status: 'ok' | 'degraded';
  timestamp: string;
  services: {
    database: 'up' | 'down';
  };
}

export type MetricAvailabilityStatus = 'evaluated' | 'not_evaluated' | 'not_available';
export type MetricMethod = 'deterministic' | 'model_assisted' | 'human';

export interface MetricScoreDto {
  value: number | null;
  status: MetricAvailabilityStatus;
  method: MetricMethod;
  evaluator: string | null;
  promptVersion?: string | null;
}

export type QuestionType =
  | 'factual'
  | 'multi_doc'
  | 'methods_results'
  | 'tables'
  | 'similar_terminology'
  | 'ambiguous'
  | 'unanswerable';

export interface EvaluationCaseDto {
  id: string;
  datasetId: string;
  question: string;
  questionType: QuestionType;
  expectedAnswer: string | null;
  relevantDocumentIds: string[];
  relevantChunkIds: string[];
  expectedCitations: string[];
  shouldAbstain: boolean;
  reviewerNotes: string | null;
  createdAt: string;
}

export interface EvaluationDatasetDto {
  id: string;
  knowledgeBaseId: string;
  name: string;
  version: string;
  description: string | null;
  caseCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationDatasetDetailDto extends EvaluationDatasetDto {
  cases: EvaluationCaseDto[];
}

export interface EvaluationRunSummaryMetricsDto {
  precisionAtK: MetricScoreDto;
  contextPrecision: MetricScoreDto;
  contextRecall: MetricScoreDto;
  mrr: MetricScoreDto;
  map: MetricScoreDto;
  faithfulness: MetricScoreDto;
  answerRelevance: MetricScoreDto;
  abstentionPrecision: MetricScoreDto;
  abstentionRecall: MetricScoreDto;
  answerCoverage: MetricScoreDto;
  citationPrecision: MetricScoreDto;
  citationRecall: MetricScoreDto;
}

export interface EvaluationOperationalSummaryDto {
  avgQueryEmbeddingMs: number | null;
  avgSearchMs: number | null;
  avgRerankingMs: number | null;
  avgContextAssemblyMs: number | null;
  avgLlmGenerationMs: number | null;
  avgTotalMs: number;
  totalInputTokens: number | null;
  totalOutputTokens: number | null;
}

export interface EvaluationRunDto {
  id: string;
  knowledgeBaseId: string;
  datasetId: string;
  datasetName: string;
  datasetVersion: string;
  datasetSize: number;
  retrievalMethod: RetrievalMethod;
  topK: number;
  embeddingModel: string;
  rerankerModel: string | null;
  llmModel: string;
  promptVersion: string;
  evaluatorModel: string | null;
  evaluatorPromptVersion: string | null;
  status: 'Running' | 'Completed' | 'Failed';
  summaryMetrics: EvaluationRunSummaryMetricsDto;
  operationalSummary: EvaluationOperationalSummaryDto;
  errorCount: number;
  skippedCount: number;
  durationMs: number | null;
  createdAt: string;
}

export interface EvaluationResultDto {
  id: string;
  runId: string;
  caseId: string;
  question: string;
  shouldAbstain: boolean;
  abstained: boolean;
  generatedAnswer: string | null;
  retrievedChunkCount: number;
  retrievedChunks: RetrievedChunkDto[];
  citations: CitationDto[];
  retrievalMetrics: Record<string, MetricScoreDto>;
  answerMetrics: Record<string, MetricScoreDto>;
  citationMetrics: Record<string, MetricScoreDto>;
  timings: StageTimingsDto | null;
  tokenUsage: TokenUsageDto | null;
  rawEvaluatorOutput: Record<string, unknown> | null;
  errorMessage: string | null;
  skipped: boolean;
  createdAt: string;
}

export interface EvaluationRunDetailDto extends EvaluationRunDto {
  results: EvaluationResultDto[];
}

