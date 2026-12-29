import { Module } from '@nestjs/common';
import { KnowledgeBasesModule } from '../knowledge-bases/knowledge-bases.module';
import { ProvidersModule } from '../providers/providers.module';
import { RetrievalModule } from '../retrieval/retrieval.module';
import { EvaluationController } from './evaluation.controller';
import { EvaluationService } from './evaluation.service';
import { LlmEvaluatorService } from './llm-evaluator.service';

@Module({
  imports: [KnowledgeBasesModule, RetrievalModule, ProvidersModule],
  controllers: [EvaluationController],
  providers: [LlmEvaluatorService, EvaluationService],
  exports: [EvaluationService],
})
export class EvaluationModule {}
