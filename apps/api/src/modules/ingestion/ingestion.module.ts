import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { StorageModule } from '../storage/storage.module';
import { VectorModule } from '../vector/vector.module';
import { ChunkerService } from './chunker.service';
import { DocumentParserService } from './document-parser.service';
import { IngestionProcessor } from './ingestion.processor';
import { INGESTION_QUEUE, IngestionService } from './ingestion.service';

@Module({
  imports: [
    BullModule.registerQueue({
      name: INGESTION_QUEUE,
    }),
    StorageModule,
    ProvidersModule,
    VectorModule,
  ],
  providers: [
    DocumentParserService,
    ChunkerService,
    IngestionService,
    IngestionProcessor,
  ],
  exports: [IngestionService],
})
export class IngestionModule {}
