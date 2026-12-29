import { Module } from '@nestjs/common';
import { QdrantVectorService } from './qdrant-vector.service';

@Module({
  providers: [QdrantVectorService],
  exports: [QdrantVectorService],
})
export class VectorModule {}
