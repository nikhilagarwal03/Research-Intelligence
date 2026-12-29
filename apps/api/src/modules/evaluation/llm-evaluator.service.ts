import { Inject, Injectable } from '@nestjs/common';
import { MetricScoreDto } from '@research-intelligence/shared';
import { LLM_PROVIDER, LlmProvider } from '../providers/llm.interface';
import { makeMetric, notEvaluatedMetric } from './metrics-calculator';

export const EVALUATOR_PROMPT_VERSION = 'eval-v1';

export interface ModelEvaluationOutput {
  faithfulness: MetricScoreDto;
  answerRelevance: MetricScoreDto;
  rawOutput: Record<string, unknown>;
}

@Injectable()
export class LlmEvaluatorService {
  constructor(@Inject(LLM_PROVIDER) private readonly llmProvider: LlmProvider) {}

  getEvaluatorInfo(): { model: string; promptVersion: string } {
    return {
      model: this.llmProvider.getModelInfo().model,
      promptVersion: EVALUATOR_PROMPT_VERSION,
    };
  }

  async evaluateAnswer(params: {
    question: string;
    contextText: string;
    answer: string;
  }): Promise<ModelEvaluationOutput> {
    const { model } = this.getEvaluatorInfo();

    try {
      const completion = await this.llmProvider.complete([
        {
          role: 'system',
          content: [
            'You are a strict RAG evaluation judge.',
            'Score two metrics from 0.0 to 1.0:',
            '1. faithfulness: are all claims in the answer supported by the context?',
            '2. answerRelevance: does the answer directly address the user question?',
            'Return ONLY valid JSON: {"faithfulness":0.0,"answerRelevance":0.0,"reasoning":"..."}',
          ].join('\n'),
        },
        {
          role: 'user',
          content: `Question: ${params.question}\n\nContext:\n${params.contextText.slice(0, 6000)}\n\nAnswer:\n${params.answer}`,
        },
      ]);

      const jsonMatch = /\{[\s\S]*\}/.exec(completion.content);
      if (!jsonMatch) {
        return {
          faithfulness: notEvaluatedMetric('model_assisted'),
          answerRelevance: notEvaluatedMetric('model_assisted'),
          rawOutput: { error: 'Evaluator returned non-JSON output', raw: completion.content },
        };
      }

      const parsed = JSON.parse(jsonMatch[0]) as {
        faithfulness?: number;
        answerRelevance?: number;
        reasoning?: string;
      };

      const faith =
        typeof parsed.faithfulness === 'number'
          ? Math.max(0, Math.min(1, parsed.faithfulness))
          : null;
      const rel =
        typeof parsed.answerRelevance === 'number'
          ? Math.max(0, Math.min(1, parsed.answerRelevance))
          : null;

      return {
        faithfulness: makeMetric(faith, 'model_assisted', model, EVALUATOR_PROMPT_VERSION),
        answerRelevance: makeMetric(rel, 'model_assisted', model, EVALUATOR_PROMPT_VERSION),
        rawOutput: {
          evaluatorModel: model,
          promptVersion: EVALUATOR_PROMPT_VERSION,
          parsed,
        },
      };
    } catch (error) {
      return {
        faithfulness: notEvaluatedMetric('model_assisted'),
        answerRelevance: notEvaluatedMetric('model_assisted'),
        rawOutput: {
          error: error instanceof Error ? error.message : 'Evaluator failed',
        },
      };
    }
  }
}
