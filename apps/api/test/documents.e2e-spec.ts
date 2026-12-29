import { BullRegistrar, getQueueToken } from '@nestjs/bullmq';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { INGESTION_QUEUE } from '../src/modules/ingestion/ingestion.service';
import { QdrantVectorService } from '../src/modules/vector/qdrant-vector.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Documents (e2e)', () => {
  let app: INestApplication;
  let tempStorageDir: string;

  const users: Array<{
    id: string;
    email: string;
    name: string;
    passwordHash: string;
    createdAt: Date;
    updatedAt: Date;
  }> = [];

  const knowledgeBases: Array<{
    id: string;
    userId: string;
    name: string;
    description: string | null;
    createdAt: Date;
    updatedAt: Date;
  }> = [];

  const documents: Array<Record<string, unknown>> = [];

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
      create: jest.fn(
        async ({ data }: { data: { email: string; name: string; passwordHash: string } }) => {
          const user = {
            id: `user-${users.length + 1}`,
            email: data.email,
            name: data.name,
            passwordHash: data.passwordHash,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          users.push(user);
          return user;
        },
      ),
    },
    knowledgeBase: {
      create: jest.fn(
        async ({ data }: { data: { userId: string; name: string; description?: string } }) => {
          const kb = {
            id: `kb-${knowledgeBases.length + 1}`,
            userId: data.userId,
            name: data.name,
            description: data.description ?? null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          knowledgeBases.push(kb);
          return kb;
        },
      ),
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        knowledgeBases.filter((kb) => kb.userId === where.userId),
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        knowledgeBases.find((kb) => kb.id === where.id) ?? null,
      ),
    },
    document: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const doc = {
          id: `doc-${documents.length + 1}`,
          author: null,
          pageCount: null,
          chunkCount: 0,
          extractedMetadata: null,
          extractedText: null,
          errorMessage: null,
          activeVersion: 1,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        documents.push(doc);
        return doc;
      }),
      count: jest.fn(async ({ where }: { where: { userId: string; knowledgeBaseId: string } }) =>
        documents.filter(
          (d) => d.userId === where.userId && d.knowledgeBaseId === where.knowledgeBaseId,
        ).length,
      ),
      findMany: jest.fn(async ({ where }: { where: { userId: string; knowledgeBaseId: string } }) =>
        documents.filter(
          (d) => d.userId === where.userId && d.knowledgeBaseId === where.knowledgeBaseId,
        ),
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        documents.find((d) => d.id === where.id) ?? null,
      ),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = documents.findIndex((d) => d.id === where.id);
        documents[idx] = { ...documents[idx], ...data, updatedAt: new Date() };
        return documents[idx];
      }),
      delete: jest.fn(async ({ where }: { where: { id: string } }) => {
        const idx = documents.findIndex((d) => d.id === where.id);
        const [removed] = documents.splice(idx, 1);
        return removed;
      }),
    },
    chunk: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    documentProcessingJob: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'job-1',
        createdAt: new Date(),
        ...data,
      })),
      update: jest.fn().mockResolvedValue({ id: 'job-1' }),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  beforeAll(async () => {
    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ri-storage-test-'));
    process.env.DATABASE_URL =
      'postgresql://research:research_dev_password@localhost:5432/research_intelligence';
    process.env.JWT_SECRET = 'test-secret-that-is-at-least-16-chars';
    process.env.STORAGE_LOCAL_PATH = tempStorageDir;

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
        upsertChunks: jest.fn().mockResolvedValue(undefined),
        deleteByDocumentId: jest.fn().mockResolvedValue(undefined),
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
    await fs.rm(tempStorageDir, { recursive: true, force: true });
  });

  it('uploads, lists, views, downloads, isolates, and deletes a document', async () => {
    const ownerRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'doc-owner@example.com', name: 'Owner', password: 'password123' })
      .expect(201);

    const otherRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'doc-other@example.com', name: 'Other', password: 'password123' })
      .expect(201);

    const kbsRes = await request(app.getHttpServer())
      .get('/api/knowledge-bases')
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .expect(200);
    const kbId = kbsRes.body[0].id;

    // Reject unsupported file extension
    await request(app.getHttpServer())
      .post(`/api/knowledge-bases/${kbId}/documents`)
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .attach('file', Buffer.from('bad'), 'malware.exe')
      .expect(400);

    // Upload valid Markdown file
    const uploadRes = await request(app.getHttpServer())
      .post(`/api/knowledge-bases/${kbId}/documents`)
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .field('title', 'Research Notes')
      .attach('file', Buffer.from('# Notes\nContent'), 'notes.md')
      .expect(201);

    expect(uploadRes.body.title).toBe('Research Notes');
    expect(['Uploaded', 'Queued']).toContain(uploadRes.body.status);
    const docId = uploadRes.body.id;

    // List documents
    const listRes = await request(app.getHttpServer())
      .get(`/api/knowledge-bases/${kbId}/documents`)
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .expect(200);
    expect(listRes.body.total).toBe(1);

    // Other user cannot read or delete
    await request(app.getHttpServer())
      .get(`/api/documents/${docId}`)
      .set('Authorization', `Bearer ${otherRes.body.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/documents/${docId}`)
      .set('Authorization', `Bearer ${otherRes.body.accessToken}`)
      .expect(403);

    // Owner can download and delete
    const dlRes = await request(app.getHttpServer())
      .get(`/api/documents/${docId}/download`)
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .expect(200);
    expect(dlRes.text).toContain('# Notes');

    await request(app.getHttpServer())
      .delete(`/api/documents/${docId}`)
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/documents/${docId}`)
      .set('Authorization', `Bearer ${ownerRes.body.accessToken}`)
      .expect(404);
  });
});
