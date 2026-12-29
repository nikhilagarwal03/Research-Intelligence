import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  AskQuestionResponseDto,
  ConversationDetailDto,
  ConversationDto,
} from '@research-intelligence/shared';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ChatService } from './chat.service';
import { AskQuestionDto, CreateConversationDto } from './dto/chat.dto';

@UseGuards(JwtAuthGuard)
@Controller('chat/conversations')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post()
  async createConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateConversationDto,
  ): Promise<ConversationDto> {
    return this.chatService.createConversation(user.id, body.knowledgeBaseId, body.title);
  }

  @Get()
  async listConversations(
    @CurrentUser() user: AuthenticatedUser,
    @Query('knowledgeBaseId') knowledgeBaseId?: string,
  ): Promise<ConversationDto[]> {
    return this.chatService.listConversations(user.id, knowledgeBaseId);
  }

  @Get(':id')
  async getConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ConversationDetailDto> {
    return this.chatService.getConversationDetails(user.id, id);
  }

  @Post(':id/messages')
  async askQuestion(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: AskQuestionDto,
  ): Promise<AskQuestionResponseDto> {
    return this.chatService.askQuestion(
      user.id,
      id,
      body.question,
      body.topK,
      body.retrievalMethod,
    );
  }
}
