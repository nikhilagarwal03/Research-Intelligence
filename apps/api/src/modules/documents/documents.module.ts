import { Module } from '@nestjs/common';
import { IngestionModule } from '../ingestion/ingestion.module';
import { KnowledgeBasesModule } from '../knowledge-bases/knowledge-bases.module';
import { StorageModule } from '../storage/storage.module';
import { VectorModule } from '../vector/vector.module';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';

@Module({
  imports: [KnowledgeBasesModule, StorageModule, IngestionModule, VectorModule],
  controllers: [DocumentsController],
  providers: [DocumentsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
