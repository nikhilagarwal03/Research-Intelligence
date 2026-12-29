import {
  AskQuestionResponseDto,
  AuthResponseDto,
  ConversationDetailDto,
  ConversationDto,
  DocumentDetailDto,
  DocumentStatus,
  DocumentSummaryDto,
  EvaluationDatasetDetailDto,
  EvaluationDatasetDto,
  EvaluationRunDetailDto,
  EvaluationRunDto,
  HealthStatusDto,
  KnowledgeBaseDto,
  PaginatedDocumentsDto,
  PaginatedTracesDto,
  QueryTraceDto,
  QuestionType,
  RetrievalMethod,
  SupportedFileType,
  UserDto,
} from '@research-intelligence/shared';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

const TOKEN_STORAGE_KEY = 'ri_access_token';

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === 'undefined') {
    return;
  }
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  const errorBody = await response.json().catch(() => ({}));
  if (typeof errorBody.message === 'string') {
    return errorBody.message;
  }
  if (Array.isArray(errorBody.message)) {
    return errorBody.message.join(', ');
  }
  return `Request failed with status ${response.status}`;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  requireAuth = false,
): Promise<T> {
  const headers = new Headers(options.headers);
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (requireAuth) {
    const token = getStoredToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return (await response.json()) as T;
}

export const apiClient = {
  health(): Promise<HealthStatusDto> {
    return request<HealthStatusDto>('/health');
  },
  register(payload: {
    email: string;
    name: string;
    password: string;
  }): Promise<AuthResponseDto> {
    return request<AuthResponseDto>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  login(payload: { email: string; password: string }): Promise<AuthResponseDto> {
    return request<AuthResponseDto>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  me(): Promise<UserDto> {
    return request<UserDto>('/auth/me', {}, true);
  },
  listKnowledgeBases(): Promise<KnowledgeBaseDto[]> {
    return request<KnowledgeBaseDto[]>('/knowledge-bases', {}, true);
  },
  uploadDocument(
    knowledgeBaseId: string,
    file: File,
    title?: string,
  ): Promise<DocumentSummaryDto> {
    const formData = new FormData();
    formData.append('file', file);
    if (title && title.trim().length > 0) {
      formData.append('title', title.trim());
    }
    return request<DocumentSummaryDto>(
      `/knowledge-bases/${knowledgeBaseId}/documents`,
      {
        method: 'POST',
        body: formData,
      },
      true,
    );
  },
  listDocuments(
    knowledgeBaseId: string,
    params: {
      search?: string;
      status?: DocumentStatus | '';
      fileType?: SupportedFileType | '';
      page?: number;
      pageSize?: number;
    } = {},
  ): Promise<PaginatedDocumentsDto> {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    if (params.fileType) query.set('fileType', params.fileType);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return request<PaginatedDocumentsDto>(
      `/knowledge-bases/${knowledgeBaseId}/documents${qs ? `?${qs}` : ''}`,
      {},
      true,
    );
  },
  getDocumentDetails(documentId: string): Promise<DocumentDetailDto> {
    return request<DocumentDetailDto>(`/documents/${documentId}`, {}, true);
  },
  async downloadDocumentFile(documentId: string, fileName: string): Promise<void> {
    const token = getStoredToken();
    const headers = new Headers();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    const response = await fetch(`${API_BASE_URL}/documents/${documentId}/download`, {
      headers,
    });
    if (!response.ok) {
      throw new Error(await parseErrorMessage(response));
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
  deleteDocument(documentId: string): Promise<{ deleted: true; id: string }> {
    return request<{ deleted: true; id: string }>(
      `/documents/${documentId}`,
      { method: 'DELETE' },
      true,
    );
  },
  reprocessDocument(documentId: string): Promise<DocumentSummaryDto> {
    return request<DocumentSummaryDto>(
      `/documents/${documentId}/reprocess`,
      { method: 'POST' },
      true,
    );
  },
  createConversation(knowledgeBaseId: string, title?: string): Promise<ConversationDto> {
    return request<ConversationDto>(
      '/chat/conversations',
      {
        method: 'POST',
        body: JSON.stringify({ knowledgeBaseId, title }),
      },
      true,
    );
  },
  listConversations(knowledgeBaseId?: string): Promise<ConversationDto[]> {
    const qs = knowledgeBaseId ? `?knowledgeBaseId=${encodeURIComponent(knowledgeBaseId)}` : '';
    return request<ConversationDto[]>(`/chat/conversations${qs}`, {}, true);
  },
  getConversation(conversationId: string): Promise<ConversationDetailDto> {
    return request<ConversationDetailDto>(`/chat/conversations/${conversationId}`, {}, true);
  },
  askQuestion(
    conversationId: string,
    question: string,
    topK = 6,
    retrievalMethod: RetrievalMethod = RetrievalMethod.Hybrid,
  ): Promise<AskQuestionResponseDto> {
    return request<AskQuestionResponseDto>(
      `/chat/conversations/${conversationId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({ question, topK, retrievalMethod }),
      },
      true,
    );
  },
  listTraces(knowledgeBaseId?: string, page = 1): Promise<PaginatedTracesDto> {
    const query = new URLSearchParams();
    if (knowledgeBaseId) query.set('knowledgeBaseId', knowledgeBaseId);
    query.set('page', String(page));
    return request<PaginatedTracesDto>(`/traces?${query.toString()}`, {}, true);
  },
  getTrace(traceId: string): Promise<QueryTraceDto> {
    return request<QueryTraceDto>(`/traces/${traceId}`, {}, true);
  },
  createEvaluationDataset(payload: {
    knowledgeBaseId: string;
    name: string;
    version: string;
    description?: string;
    cases: Array<{
      question: string;
      questionType: QuestionType;
      expectedAnswer?: string;
      relevantDocumentIds?: string[];
      relevantChunkIds?: string[];
      expectedCitations?: string[];
      shouldAbstain: boolean;
      reviewerNotes?: string;
    }>;
  }): Promise<EvaluationDatasetDetailDto> {
    return request<EvaluationDatasetDetailDto>(
      '/evaluation/datasets',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true,
    );
  },
  listEvaluationDatasets(): Promise<EvaluationDatasetDto[]> {
    return request<EvaluationDatasetDto[]>('/evaluation/datasets', {}, true);
  },
  getEvaluationDataset(datasetId: string): Promise<EvaluationDatasetDetailDto> {
    return request<EvaluationDatasetDetailDto>(`/evaluation/datasets/${datasetId}`, {}, true);
  },
  startEvaluationRun(payload: {
    datasetId: string;
    retrievalMethod: RetrievalMethod;
    topK?: number;
    runModelEvaluators?: boolean;
  }): Promise<EvaluationRunDetailDto> {
    return request<EvaluationRunDetailDto>(
      '/evaluation/runs',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true,
    );
  },
  listEvaluationRuns(datasetId?: string): Promise<EvaluationRunDto[]> {
    const qs = datasetId ? `?datasetId=${encodeURIComponent(datasetId)}` : '';
    return request<EvaluationRunDto[]>(`/evaluation/runs${qs}`, {}, true);
  },
  getEvaluationRun(runId: string): Promise<EvaluationRunDetailDto> {
    return request<EvaluationRunDetailDto>(`/evaluation/runs/${runId}`, {}, true);
  },
  compareEvaluationRuns(runIds: string[]): Promise<EvaluationRunDto[]> {
    const qs = encodeURIComponent(runIds.join(','));
    return request<EvaluationRunDto[]>(`/evaluation/compare?runIds=${qs}`, {}, true);
  },
};
