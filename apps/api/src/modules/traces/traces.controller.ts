import { Type } from 'class-transformer';
import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { PaginatedTracesDto, QueryTraceDto } from '@research-intelligence/shared';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TracesService } from './traces.service';

export class ListTracesQueryDto {
  @IsOptional()
  @IsString()
  knowledgeBaseId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;
}

@UseGuards(JwtAuthGuard)
@Controller('traces')
export class TracesController {
  constructor(private readonly tracesService: TracesService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListTracesQueryDto,
  ): Promise<PaginatedTracesDto> {
    return this.tracesService.listForUser(user.id, query);
  }

  @Get(':id')
  async getOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<QueryTraceDto> {
    return this.tracesService.getById(user.id, id);
  }
}
