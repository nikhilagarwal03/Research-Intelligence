import { BullRegistrar, getQueueToken } from '@nestjs/bullmq';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { RetrievalMethod } from '@research-intelligence/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { INGESTION_QUEUE } from '../src/modules/ingestion/ingestion.service';
import { LLM_PROVIDER } from '../src/modules/providers/llm.interface';
import { RetrievalService } from '../src/modules/retrieval/retrieval.service';
import { QdrantVectorService } from '../src/modules/vector/qdrant-vector.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Chat and Query Trace (e2e)', () => {
  let app: INestApplication;

  const users: Array<Record<string, unknown>> = [];
  const knowledgeBases: Array<Record<string, unknown>> = [];
  const conversations: Array<Record<string, unknown>> = [];
  const messages: Array<Record<string, unknown>> = [];
  const traces: Array<Record<string, unknown>> = [];

  const mockPrisma: Record<string, unknown> = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    $transaction: jest.fn(
      async (fn: (tx: Record<string, unknown>) => Promise<unknown>) => fn(mockPrisma),
    ),
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id?: string; email?: string } }) => {
        if (where.id) return users.find((u) => u.id === where.id) ?? null;
        if (where.email) return users.find((u) => u.email === where.email) ?? null;
        return null;
      }),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const user = { id: `user-${users.length + 1}`, createdAt: new Date(), updatedAt: new Date(), ...data };
        users.push(user);
        return user;
      }),
    },
    knowledgeBase: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const kb = { id: `kb-${knowledgeBases.length + 1}`, description: null, createdAt: new Date(), updatedAt: new Date(), ...data };
        knowledgeBases.push(kb);
        return kb;
      }),
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        knowledgeBases.filter((kb) => kb.userId === where.userId),
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        knowledgeBases.find((kb) => kb.id === where.id) ?? null,
      ),
    },
    conversation: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const conv = { id: `conv-${conversations.length + 1}`, createdAt: new Date(), updatedAt: new Date(), ...data };
        conversations.push(conv);
        return conv;
      }),
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        conversations.filter((c) => c.userId === where.userId),
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        conversations.find((c) => c.id === where.id) ?? null,
      ),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = conversations.findIndex((c) => c.id === where.id);
        conversations[idx] = { ...conversations[idx], ...data };
        return conversations[idx];
      }),
    },
    message: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const msg = { id: `msg-${messages.length + 1}`, createdAt: new Date(), ...data };
        messages.push(msg);
        return msg;
      }),
      findMany: jest.fn(async ({ where }: { where: { conversationId: string } }) =>
        messages.filter((m) => m.conversationId === where.conversationId),
      ),
    },
    queryTrace: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const trace = { id: `trace-${traces.length + 1}`, createdAt: new Date(), ...data };
        traces.push(trace);
        return trace;
      }),
      count: jest.fn(async ({ where }: { where: { userId: string } }) =>
        traces.filter((t) => t.userId === where.userId).length,
      ),
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        traces.filter((t) => t.userId === where.userId),
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        traces.find((t) => t.id === where.id) ?? null,
      ),
    },
  };

  beforeAll(async () => {
    process.env.DATABASE_URL =
      'postgresql://research:research_dev_password@localhost:5432/research_intelligence';
    process.env.JWT_SECRET = 'test-secret-that-is-at-least-16-chars';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(getQueueToken(INGESTION_QUEUE))
      .useValue({ add: jest.fn().mockResolvedValue({ id: 'bull-1' }) })
      .overrideProvider(BullRegistrar)
      .useValue({ onModuleInit: jest.fn() })
      .overrideProvider(QdrantVectorService)
      .useValue({
        upsertChunks: jest.fn(),
        deleteByDocumentId: jest.fn(),
        searchChunks: jest.fn(),
      })
      .overrideProvider(RetrievalService)
      .useValue({
        retrieve: jest.fn().mockResolvedValue({
          method: RetrievalMethod.Dense,
          rerankedResults: null,
          retrievalSettings: { topK: 6 },
          queryEmbeddingMs: 12,
          searchMs: 8,
          rerankingMs: null,
          chunks: [
            {
              chunkId: 'chunk-1',
              documentId: 'doc-1',
              documentTitle: 'Paper A',
              chunkOrder: 0,
              text: 'The experiment achieved 94% accuracy on the benchmark.',
              pageNumber: 3,
              sectionTitle: 'Results',
              score: 0.92,
              scoreType: 'cosine_similarity',
            },
          ],
        }),
      })
      .overrideProvider(LLM_PROVIDER)
      .useValue({
        getModelInfo: () => ({ provider: 'openrouter', model: 'test-model' }),
        complete: jest.fn().mockResolvedValue({
          content: 'The experiment achieved 94% accuracy [C1].',
          model: 'test-model',
          inputTokens: 120,
          outputTokens: 15,
          totalTokens: 135,
        }),
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers a question with citations, stores a trace, and enforces isolation', async () => {
    const ownerRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'chat-owner@example.com', name: 'Owner', password: 'password123' })
      .expect(201);

    const otherRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'chat-other@example.com', name: 'Other', password: 'password123' })
      .expect(201);

    const kbsRes = await request(app.getHttpServer())
      .get('/api/knowledge-bases')
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .expect(200);
    const kbId = kbsRes.body[0].id;

    const convRes = await request(app.getHttpServer())
      .post('/api/chat/conversations')
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .send({ knowledgeBaseId: kbId })
      .expect(201);

    const askRes = await request(app.getHttpServer())
      .post(`/api/chat/conversations/${convRes.body.id}/messages`)
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .send({ question: 'What accuracy did the experiment achieve?' })
      .expect(201);

    expect(askRes.body.assistantMessage.abstained).toBe(false);
    expect(askRes.body.assistantMessage.citations).toHaveLength(1);
    expect(askRes.body.assistantMessage.citations[0].documentTitle).toBe('Paper A');
    expect(askRes.body.trace.tokenUsage.totalTokens).toBe(135);

    const traceId = askRes.body.trace.id;

    // Owner can list traces
    const traceListRes = await request(app.getHttpServer())
      .get('/api/traces')
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .expect(200);
    expect(traceListRes.body.total).toBe(1);

    // Other user cannot access conversation or trace
    await request(app.getHttpServer())
      .get(`/api/chat/conversations/${convRes.body.id}`)
      .set('Authorization', `Bearer ${otherRes.body.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/traces/${traceId}`)
      .set('Authorization', `Bearer ${otherRes.body.accessToken}`)
      .expect(403);
  });
});
