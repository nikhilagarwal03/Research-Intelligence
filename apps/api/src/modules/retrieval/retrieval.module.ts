import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { VectorModule } from '../vector/vector.module';
import { Bm25RetrieverService } from './bm25-retriever.service';
import { RetrievalService } from './retrieval.service';

@Module({
  imports: [ProvidersModule, VectorModule],
  providers: [Bm25RetrieverService, RetrievalService],
  exports: [Bm25RetrieverService, RetrievalService],
})
export class RetrievalModule {}
