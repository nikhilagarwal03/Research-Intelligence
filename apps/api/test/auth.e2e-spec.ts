import { BullRegistrar, getQueueToken } from '@nestjs/bullmq';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { INGESTION_QUEUE } from '../src/modules/ingestion/ingestion.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Auth and Access Control (e2e)', () => {
  let app: INestApplication;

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
      create: jest.fn(async ({ data }: { data: { email: string; name: string; passwordHash: string } }) => {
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
      }),
    },
    knowledgeBase: {
      create: jest.fn(async ({ data }: { data: { userId: string; name: string; description?: string } }) => {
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
      }),
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        knowledgeBases.filter((kb) => kb.userId === where.userId),
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        knowledgeBases.find((kb) => kb.id === where.id) ?? null,
      ),
    },
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = 'postgresql://research:research_dev_password@localhost:5432/research_intelligence';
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

  it('GET /api/health returns ok', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.services.database).toBe('up');
  });

  it('rejects unauthenticated requests to protected routes', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    await request(app.getHttpServer()).get('/api/knowledge-bases').expect(401);
  });

  it('registers users and enforces knowledge base isolation', async () => {
    const user1Res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'u1@example.com', name: 'User One', password: 'password123' })
      .expect(201);

    const user2Res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'u2@example.com', name: 'User Two', password: 'password123' })
      .expect(201);

    const kbListRes = await request(app.getHttpServer())
      .get('/api/knowledge-bases')
      .set('Authorization', `Bearer ${user1Res.body.accessToken}`)
      .expect(200);

    expect(kbListRes.body).toHaveLength(1);
    const user1KbId = kbListRes.body[0].id;

    // User 2 cannot access User 1's knowledge base
    await request(app.getHttpServer())
      .get(`/api/knowledge-bases/${user1KbId}`)
      .set('Authorization', `Bearer ${user2Res.body.accessToken}`)
      .expect(403);
  });
});
