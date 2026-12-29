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

describe('Evaluation Dashboard & Comparison (e2e)', () => {
  let app: INestApplication;

  const users: Array<Record<string, unknown>> = [];
  const knowledgeBases: Array<Record<string, unknown>> = [];
  const datasets: Array<Record<string, unknown>> = [];
  const cases: Array<Record<string, unknown>> = [];
  const runs: Array<Record<string, unknown>> = [];
  const results: Array<Record<string, unknown>> = [];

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
    evaluationDataset: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const ds = { id: `ds-${datasets.length + 1}`, createdAt: new Date(), updatedAt: new Date(), ...data };
        datasets.push(ds);
        return ds;
      }),
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        datasets
          .filter((d) => d.userId === where.userId)
          .map((d) => ({
            ...d,
            _count: { cases: cases.filter((c) => c.datasetId === d.id).length },
          })),
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const ds = datasets.find((d) => d.id === where.id);
        if (!ds) return null;
        return {
          ...ds,
          cases: cases.filter((c) => c.datasetId === ds.id),
        };
      }),
    },
    evaluationCase: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const c = { id: `case-${cases.length + 1}`, createdAt: new Date(), ...data };
        cases.push(c);
        return c;
      }),
    },
    evaluationRun: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const r = { id: `run-${runs.length + 1}`, errorCount: 0, skippedCount: 0, durationMs: null, createdAt: new Date(), ...data };
        runs.push(r);
        return r;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = runs.findIndex((r) => r.id === where.id);
        runs[idx] = { ...runs[idx], ...data };
        return runs[idx];
      }),
      findMany: jest.fn(async ({ where }: { where: { userId?: string; id?: { in: string[] } } }) => {
        if (where.id?.in) return runs.filter((r) => where.id!.in.includes(String(r.id)));
        return runs.filter((r) => r.userId === where.userId);
      }),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const r = runs.find((run) => run.id === where.id);
        if (!r) return null;
        return {
          ...r,
          results: results.filter((res) => res.runId === r.id),
        };
      }),
    },
    evaluationResult: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const res = { id: `res-${results.length + 1}`, createdAt: new Date(), ...data };
        results.push(res);
        return res;
      }),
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
      .useValue({ upsertChunks: jest.fn(), deleteByDocumentId: jest.fn(), searchChunks: jest.fn() })
      .overrideProvider(RetrievalService)
      .useValue({
        retrieve: jest.fn().mockResolvedValue({
          method: RetrievalMethod.BM25,
          rerankedResults: null,
          retrievalSettings: { topK: 5 },
          queryEmbeddingMs: null,
          searchMs: 4,
          rerankingMs: null,
          chunks: [
            {
              chunkId: 'c1',
              documentId: 'd1',
              documentTitle: 'Doc 1',
              chunkOrder: 0,
              text: 'Answer is 42.',
              pageNumber: 1,
              sectionTitle: null,
              score: 1.8,
              scoreType: 'bm25',
            },
          ],
        }),
      })
      .overrideProvider(LLM_PROVIDER)
      .useValue({
        getModelInfo: () => ({ provider: 'openrouter', model: 'test-model' }),
        complete: jest.fn().mockResolvedValue({
          content: 'The answer is 42 [C1].',
          model: 'test-model',
          inputTokens: 40,
          outputTokens: 10,
          totalTokens: 50,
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

  it('creates a dataset, executes two runs, compares them, and enforces isolation', async () => {
    const ownerRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'eval-owner@example.com', name: 'Owner', password: 'password123' })
      .expect(201);

    const otherRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'eval-other@example.com', name: 'Other', password: 'password123' })
      .expect(201);

    const kbsRes = await request(app.getHttpServer())
      .get('/api/knowledge-bases')
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .expect(200);
    const kbId = kbsRes.body[0].id;

    const dsRes = await request(app.getHttpServer())
      .post('/api/evaluation/datasets')
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .send({
        knowledgeBaseId: kbId,
        name: 'core-bench',
        version: 'v1',
        cases: [
          {
            question: 'What is the answer?',
            questionType: 'factual',
            relevantChunkIds: ['c1'],
            shouldAbstain: false,
          },
        ],
      })
      .expect(201);

    const run1Res = await request(app.getHttpServer())
      .post('/api/evaluation/runs')
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .send({
        datasetId: dsRes.body.id,
        retrievalMethod: RetrievalMethod.BM25,
        topK: 5,
      })
      .expect(201);

    const run2Res = await request(app.getHttpServer())
      .post('/api/evaluation/runs')
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .send({
        datasetId: dsRes.body.id,
        retrievalMethod: RetrievalMethod.Dense,
        topK: 5,
      })
      .expect(201);

    const compareRes = await request(app.getHttpServer())
      .get(`/api/evaluation/compare?runIds=${run1Res.body.id},${run2Res.body.id}`)
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .expect(200);

    expect(compareRes.body).toHaveLength(2);

    // Other user cannot view dataset or run
    await request(app.getHttpServer())
      .get(`/api/evaluation/datasets/${dsRes.body.id}`)
      .set('Authorization', `Bearer ${otherRes.body.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/evaluation/runs/${run1Res.body.id}`)
      .set('Authorization', `Bearer ${otherRes.body.accessToken}`)
      .expect(403);
  });
});
