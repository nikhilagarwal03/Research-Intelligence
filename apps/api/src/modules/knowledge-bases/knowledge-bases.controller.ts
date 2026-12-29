import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { KnowledgeBaseDto } from '@research-intelligence/shared';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { KnowledgeBasesService } from './knowledge-bases.service';

@UseGuards(JwtAuthGuard)
@Controller('knowledge-bases')
export class KnowledgeBasesController {
  constructor(private readonly knowledgeBasesService: KnowledgeBasesService) {}

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser): Promise<KnowledgeBaseDto[]> {
    return this.knowledgeBasesService.listForUser(user.id);
  }

  @Get(':id')
  async getOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<KnowledgeBaseDto> {
    return this.knowledgeBasesService.findOwnedById(user.id, id);
  }
}
