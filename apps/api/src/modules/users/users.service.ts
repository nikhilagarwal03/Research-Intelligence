import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { id },
    });
  }

  async createWithDefaultKnowledgeBase(input: {
    email: string;
    name: string;
    passwordHash: string;
  }): Promise<User> {
    const normalizedEmail = input.email.toLowerCase().trim();
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          name: input.name.trim(),
          passwordHash: input.passwordHash,
        },
      });

      await tx.knowledgeBase.create({
        data: {
          userId: user.id,
          name: 'Default Knowledge Base',
          description: 'Your private research document collection',
        },
      });

      return user;
    });
  }
}
