import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { KnowledgeBasesService } from '../knowledge-bases/knowledge-bases.service';
import { TracesService } from './traces.service';

describe('TracesService', () => {
  let service: TracesService;
  let prisma: {
    queryTrace: {
      count: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
    };
  };
  let kbService: jest.Mocked<KnowledgeBasesService>;

  beforeEach(() => {
    prisma = {
      queryTrace: {
        count: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
    };
    kbService = {
      findOwnedById: jest.fn(),
    } as unknown as jest.Mocked<KnowledgeBasesService>;

    service = new TracesService(prisma as unknown as PrismaService, kbService);
  });

  it('blocks another user from viewing a query trace', async () => {
    prisma.queryTrace.findUnique.mockResolvedValue({
      id: 'trace-1',
      userId: 'user-1',
    });

    await expect(service.getById('user-2', 'trace-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('throws NotFoundException when trace does not exist', async () => {
    prisma.queryTrace.findUnique.mockResolvedValue(null);

    await expect(service.getById('user-1', 'missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
