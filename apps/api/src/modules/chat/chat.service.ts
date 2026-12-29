import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Conversation, Message } from '@prisma/client';
import {
  AskQuestionResponseDto,
  CitationDto,
  ConversationDetailDto,
  ConversationDto,
  MessageDto,
  RetrievalMethod,
  StageTimingsDto,
  TokenUsageDto,
} from '@research-intelligence/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { KnowledgeBasesService } from '../knowledge-bases/knowledge-bases.service';
import { LLM_PROVIDER, LlmProvider } from '../providers/llm.interface';
import { RetrievalService } from '../retrieval/retrieval.service';
import { TracesService } from '../traces/traces.service';
import {
  buildRagContextBlock,
  buildRagSystemPrompt,
  parseRagAnswer,
  RAG_PROMPT_VERSION,
} from './rag-prompt';

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledgeBasesService: KnowledgeBasesService,
    private readonly retrievalService: RetrievalService,
    private readonly tracesService: TracesService,
    @Inject(LLM_PROVIDER) private readonly llmProvider: LlmProvider,
  ) {}

  private toConversationDto(conv: Conversation): ConversationDto {
    return {
      id: conv.id,
      knowledgeBaseId: conv.knowledgeBaseId,
      title: conv.title,
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
    };
  }

  private toMessageDto(msg: Message): MessageDto {
    return {
      id: msg.id,
      conversationId: msg.conversationId,
      role: msg.role as 'user' | 'assistant',
      content: msg.content,
      abstained: msg.abstained,
      citations: Array.isArray(msg.citations) ? (msg.citations as unknown as CitationDto[]) : [],
      queryTraceId: msg.queryTraceId,
      createdAt: msg.createdAt.toISOString(),
    };
  }

  private async findOwnedConversationOrThrow(
    userId: string,
    conversationId: string,
  ): Promise<Conversation> {
    const conv = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
    });

    if (!conv) {
      throw new NotFoundException('Conversation not found');
    }

    if (conv.userId !== userId) {
      throw new ForbiddenException('You do not have access to this conversation');
    }

    return conv;
  }

  async createConversation(
    userId: string,
    knowledgeBaseId: string,
    title?: string,
  ): Promise<ConversationDto> {
    await this.knowledgeBasesService.findOwnedById(userId, knowledgeBaseId);

    const created = await this.prisma.conversation.create({
      data: {
        userId,
        knowledgeBaseId,
        title: title?.trim() || 'New Research Conversation',
      },
    });

    return this.toConversationDto(created);
  }

  async listConversations(userId: string, knowledgeBaseId?: string): Promise<ConversationDto[]> {
    if (knowledgeBaseId) {
      await this.knowledgeBasesService.findOwnedById(userId, knowledgeBaseId);
    }

    const items = await this.prisma.conversation.findMany({
      where: {
        userId,
        ...(knowledgeBaseId ? { knowledgeBaseId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });

    return items.map((c) => this.toConversationDto(c));
  }

  async getConversationDetails(
    userId: string,
    conversationId: string,
  ): Promise<ConversationDetailDto> {
    const conv = await this.findOwnedConversationOrThrow(userId, conversationId);
    const messages = await this.prisma.message.findMany({
      where: { conversationId: conv.id },
      orderBy: { createdAt: 'asc' },
    });

    return {
      ...this.toConversationDto(conv),
      messages: messages.map((m) => this.toMessageDto(m)),
    };
  }

  async askQuestion(
    userId: string,
    conversationId: string,
    question: string,
    topK = 6,
    retrievalMethod: RetrievalMethod = RetrievalMethod.Hybrid,
  ): Promise<AskQuestionResponseDto> {
    const totalStart = Date.now();
    const conv = await this.findOwnedConversationOrThrow(userId, conversationId);
    await this.knowledgeBasesService.findOwnedById(userId, conv.knowledgeBaseId);

    const cleanedQuestion = question.trim();

    const retrieval = await this.retrievalService.retrieve({
      userId,
      knowledgeBaseId: conv.knowledgeBaseId,
      query: cleanedQuestion,
      topK,
      method: retrievalMethod,
    });

    const contextStart = Date.now();
    const selectedChunks = retrieval.chunks.slice(0, topK);
    const contextBlock = buildRagContextBlock(selectedChunks);
    const contextAssemblyMs = Date.now() - contextStart;

    let answerText: string;
    let abstained: boolean;
    let citations: CitationDto[];
    let modelName = this.llmProvider.getModelInfo().model;
    let llmGenerationMs: number | null = null;
    let tokenUsage: TokenUsageDto | null = null;

    if (selectedChunks.length === 0) {
      abstained = true;
      citations = [];
      answerText =
        'The selected knowledge base does not contain any indexed passages relevant to your question.';
    } else {
      const llmStart = Date.now();
      const completion = await this.llmProvider.complete([
        { role: 'system', content: buildRagSystemPrompt() },
        {
          role: 'user',
          content: `Context passages:\n\n${contextBlock}\n\nQuestion: ${cleanedQuestion}`,
        },
      ]);
      llmGenerationMs = Date.now() - llmStart;
      modelName = completion.model;
      tokenUsage = {
        inputTokens: completion.inputTokens,
        outputTokens: completion.outputTokens,
        totalTokens: completion.totalTokens,
      };

      const parsed = parseRagAnswer(completion.content, selectedChunks);
      answerText = parsed.answer;
      abstained = parsed.abstained;
      citations = parsed.citations;
    }

    const timings: StageTimingsDto = {
      queryEmbeddingMs: retrieval.queryEmbeddingMs,
      searchMs: retrieval.searchMs,
      rerankingMs: retrieval.rerankingMs,
      contextAssemblyMs,
      llmGenerationMs,
      totalMs: Date.now() - totalStart,
    };

    const result = await this.prisma.$transaction(async (tx) => {
      const userMsg = await tx.message.create({
        data: {
          conversationId: conv.id,
          role: 'user',
          content: cleanedQuestion,
          abstained: false,
          citations: [],
        },
      });

      const trace = await tx.queryTrace.create({
        data: {
          userId,
          knowledgeBaseId: conv.knowledgeBaseId,
          conversationId: conv.id,
          originalQuestion: cleanedQuestion,
          processedQuery: cleanedQuestion,
          retrievalMethod: retrieval.method,
          retrievalSettings: retrieval.retrievalSettings as unknown as object,
          retrievedChunks: retrieval.chunks as unknown as object,
          rerankedResults: retrieval.rerankedResults
            ? (retrieval.rerankedResults as unknown as object)
            : undefined,
          finalContextChunkIds: selectedChunks.map((c) => c.chunkId) as unknown as object,
          modelName,
          promptVersion: RAG_PROMPT_VERSION,
          answer: answerText,
          abstained,
          citations: citations as unknown as object,
          timings: timings as unknown as object,
          tokenUsage: tokenUsage ? (tokenUsage as unknown as object) : undefined,
          errors: [],
        },
      });

      const assistantMsg = await tx.message.create({
        data: {
          conversationId: conv.id,
          role: 'assistant',
          content: answerText,
          abstained,
          citations: citations as unknown as object,
          queryTraceId: trace.id,
        },
      });

      await tx.conversation.update({
        where: { id: conv.id },
        data: {
          ...(conv.title === 'New Research Conversation'
            ? { title: cleanedQuestion.slice(0, 80) }
            : {}),
          updatedAt: new Date(),
        },
      });

      return { userMsg, assistantMsg, trace };
    });

    return {
      userMessage: this.toMessageDto(result.userMsg),
      assistantMessage: this.toMessageDto(result.assistantMsg),
      trace: this.tracesService.toDto(result.trace),
    };
  }
}
