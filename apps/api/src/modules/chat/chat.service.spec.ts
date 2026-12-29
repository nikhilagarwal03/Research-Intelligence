import { ForbiddenException } from '@nestjs/common';
import { RetrievalMethod } from '@research-intelligence/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { KnowledgeBasesService } from '../knowledge-bases/knowledge-bases.service';
import { LlmProvider } from '../providers/llm.interface';
import { RetrievalService } from '../retrieval/retrieval.service';
import { TracesService } from '../traces/traces.service';
import { ChatService } from './chat.service';

describe('ChatService', () => {
  let service: ChatService;
  let prisma: {
    conversation: { findUnique: jest.Mock; create: jest.Mock; update: jest.Mock };
    message: { create: jest.Mock };
    queryTrace: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  let kbService: jest.Mocked<KnowledgeBasesService>;
  let retrievalService: jest.Mocked<RetrievalService>;
  let llmProvider: jest.Mocked<LlmProvider>;
  let tracesService: TracesService;

  beforeEach(() => {
    prisma = {
      conversation: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      message: {
        create: jest.fn(async ({ data }) => ({
          id: `msg-${Math.random()}`,
          createdAt: new Date(),
          ...data,
        })),
      },
      queryTrace: {
        create: jest.fn(async ({ data }) => ({
          id: 'trace-1',
          createdAt: new Date(),
          ...data,
        })),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
    };

    kbService = {
      findOwnedById: jest.fn().mockResolvedValue({ id: 'kb-1', userId: 'user-1' }),
    } as unknown as jest.Mocked<KnowledgeBasesService>;

    retrievalService = {
      retrieve: jest.fn(),
    } as unknown as jest.Mocked<RetrievalService>;

    llmProvider = {
      getModelInfo: jest.fn().mockReturnValue({ provider: 'openrouter', model: 'gpt-4o-mini' }),
      complete: jest.fn(),
    };

    tracesService = new TracesService(prisma as unknown as PrismaService, kbService);

    service = new ChatService(
      prisma as unknown as PrismaService,
      kbService,
      retrievalService,
      tracesService,
      llmProvider,
    );
  });

  it('abstains without calling LLM when zero chunks are retrieved', async () => {
    prisma.conversation.findUnique.mockResolvedValue({
      id: 'conv-1',
      userId: 'user-1',
      knowledgeBaseId: 'kb-1',
      title: 'New Research Conversation',
    });
    retrievalService.retrieve.mockResolvedValue({
      method: RetrievalMethod.Dense,
      chunks: [],
      rerankedResults: null,
      retrievalSettings: { topK: 6 },
      queryEmbeddingMs: 5,
      searchMs: 3,
      rerankingMs: null,
    });

    const res = await service.askQuestion('user-1', 'conv-1', 'What is dark matter?');

    expect(llmProvider.complete).not.toHaveBeenCalled();
    expect(res.assistantMessage.abstained).toBe(true);
    expect(res.assistantMessage.citations).toEqual([]);
    expect(res.trace.id).toBe('trace-1');
  });

  it('rejects asking a question on another user conversation', async () => {
    prisma.conversation.findUnique.mockResolvedValue({
      id: 'conv-1',
      userId: 'user-1',
      knowledgeBaseId: 'kb-1',
    });

    await expect(
      service.askQuestion('user-2', 'conv-1', 'Hello?'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
