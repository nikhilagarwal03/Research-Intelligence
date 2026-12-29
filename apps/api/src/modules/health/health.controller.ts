import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { HealthStatusDto } from '@research-intelligence/shared';
import { PrismaService } from '../../prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check(): Promise<HealthStatusDto> {
    let databaseStatus: 'up' | 'down' = 'down';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      databaseStatus = 'up';
    } catch {
      databaseStatus = 'down';
    }

    const payload: HealthStatusDto = {
      status: databaseStatus === 'up' ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      services: {
        database: databaseStatus,
      },
    };

    if (databaseStatus === 'down') {
      throw new ServiceUnavailableException(payload);
    }

    return payload;
  }
}
