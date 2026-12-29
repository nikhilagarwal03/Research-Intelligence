import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  DocumentDetailDto,
  DocumentSummaryDto,
  PaginatedDocumentsDto,
} from '@research-intelligence/shared';
import { Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DocumentsService } from './documents.service';
import { ListDocumentsQueryDto, UploadDocumentBodyDto } from './dto/documents.dto';

@UseGuards(JwtAuthGuard)
@Controller()
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post('knowledge-bases/:kbId/documents')
  @UseInterceptors(FileInterceptor('file'))
  async upload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('kbId') kbId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: UploadDocumentBodyDto,
  ): Promise<DocumentSummaryDto> {
    return this.documentsService.uploadDocument(user.id, kbId, file, body.title);
  }

  @Get('knowledge-bases/:kbId/documents')
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('kbId') kbId: string,
    @Query() query: ListDocumentsQueryDto,
  ): Promise<PaginatedDocumentsDto> {
    return this.documentsService.listDocuments(user.id, kbId, query);
  }

  @Get('documents/:id')
  async getDetails(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<DocumentDetailDto> {
    return this.documentsService.getDocumentDetails(user.id, id);
  }

  @Post('documents/:id/reprocess')
  async reprocess(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<DocumentSummaryDto> {
    return this.documentsService.reprocessDocument(user.id, id);
  }

  @Get('documents/:id/download')
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.documentsService.downloadOriginalFile(user.id, id);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(file.fileName)}"`,
    );
    res.send(file.buffer);
  }

  @Delete('documents/:id')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.documentsService.deleteDocument(user.id, id);
  }
}
