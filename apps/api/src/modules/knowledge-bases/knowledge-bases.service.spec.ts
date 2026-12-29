import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { KnowledgeBasesService } from './knowledge-bases.service';

describe('KnowledgeBasesService', () => {
  let service: KnowledgeBasesService;
  let prisma: {
    knowledgeBase: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
    };
  };

  beforeEach(() => {
    prisma = {
      knowledgeBase: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
    };
    service = new KnowledgeBasesService(prisma as unknown as PrismaService);
  });

  it('returns knowledge base when owned by user', async () => {
    prisma.knowledgeBase.findUnique.mockResolvedValue({
      id: 'kb-1',
      userId: 'user-1',
      name: 'My KB',
      description: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    const kb = await service.findOwnedById('user-1', 'kb-1');
    expect(kb.id).toBe('kb-1');
  });

  it('throws ForbiddenException when another user accesses the knowledge base', async () => {
    prisma.knowledgeBase.findUnique.mockResolvedValue({
      id: 'kb-1',
      userId: 'user-1',
      name: 'My KB',
      description: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(service.findOwnedById('user-2', 'kb-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('throws NotFoundException when knowledge base does not exist', async () => {
    prisma.knowledgeBase.findUnique.mockResolvedValue(null);

    await expect(service.findOwnedById('user-1', 'missing-kb')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
