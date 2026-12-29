import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { KnowledgeBaseDto } from '@research-intelligence/shared';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class KnowledgeBasesService {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(userId: string): Promise<KnowledgeBaseDto[]> {
    const items = await this.prisma.knowledgeBase.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });

    return items.map((kb) => ({
      id: kb.id,
      userId: kb.userId,
      name: kb.name,
      description: kb.description,
      createdAt: kb.createdAt.toISOString(),
      updatedAt: kb.updatedAt.toISOString(),
    }));
  }

  async findOwnedById(userId: string, knowledgeBaseId: string): Promise<KnowledgeBaseDto> {
    const kb = await this.prisma.knowledgeBase.findUnique({
      where: { id: knowledgeBaseId },
    });

    if (!kb) {
      throw new NotFoundException('Knowledge base not found');
    }

    if (kb.userId !== userId) {
      throw new ForbiddenException('You do not have access to this knowledge base');
    }

    return {
      id: kb.id,
      userId: kb.userId,
      name: kb.name,
      description: kb.description,
      createdAt: kb.createdAt.toISOString(),
      updatedAt: kb.updatedAt.toISOString(),
    };
  }
}
