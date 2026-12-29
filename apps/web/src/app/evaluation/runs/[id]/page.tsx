'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { EvaluationRunDetailDto, MetricScoreDto } from '@research-intelligence/shared';
import { apiClient } from '@/lib/api';

function formatMetric(metric: MetricScoreDto | undefined): string {
  if (!metric) return 'Not available';
  if (metric.status === 'not_evaluated') return 'Not evaluated';
  if (metric.status === 'not_available' || metric.value === null) return 'Not available';
  return `${metric.value.toFixed(3)} (${metric.method})`;
}

export default function EvaluationRunDetailPage() {
  const params = useParams<{ id: string }>();
  const [run, setRun] = useState<EvaluationRunDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!params.id) return;
    setLoading(true);
    apiClient
      .getEvaluationRun(params.id)
      .then(setRun)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load run details'))
      .finally(() => setLoading(false));
  }, [params.id]);

  if (loading) {
    return <p className="text-sm text-slate-600">Loading evaluation run...</p>;
  }

  if (error || !run) {
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error ?? 'Evaluation run not found'}
        </div>
        <Link href="/evaluation" className="text-sm text-slate-900 underline">
          Back to Evaluation Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/evaluation" className="text-sm text-slate-600 hover:underline">
          ← Back to Evaluation Dashboard
        </Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">
          Run: {run.datasetName} ({run.datasetVersion})
        </h1>
        <p className="text-xs text-slate-500">
          Run ID: {run.id} · {new Date(run.createdAt).toLocaleString()} · Status: {run.status}
        </p>
      </div>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs space-y-1.5">
          <h2 className="text-sm font-medium text-slate-900">Configuration</h2>
          <div>Retrieval Method: {run.retrievalMethod}</div>
          <div>Top K: {run.topK}</div>
          <div>Embedding Model: {run.embeddingModel}</div>
          <div>Reranker: {run.rerankerModel ?? 'Not used'}</div>
          <div>LLM Model: {run.llmModel}</div>
          <div>Prompt Version: {run.promptVersion}</div>
          <div>
            Evaluator: {run.evaluatorModel ?? 'Not evaluated'}{' '}
            {run.evaluatorPromptVersion ? `(${run.evaluatorPromptVersion})` : ''}
          </div>
          <div>Duration: {run.durationMs !== null ? `${run.durationMs} ms` : 'Not available'}</div>
          <div>
            Errors / Skipped: {run.errorCount} / {run.skippedCount}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs space-y-1.5">
          <h2 className="text-sm font-medium text-slate-900">Summary Metrics</h2>
          <div>Precision@K: {formatMetric(run.summaryMetrics.precisionAtK)}</div>
          <div>Context Precision: {formatMetric(run.summaryMetrics.contextPrecision)}</div>
          <div>Context Recall: {formatMetric(run.summaryMetrics.contextRecall)}</div>
          <div>MRR: {formatMetric(run.summaryMetrics.mrr)}</div>
          <div>MAP: {formatMetric(run.summaryMetrics.map)}</div>
          <div>Faithfulness: {formatMetric(run.summaryMetrics.faithfulness)}</div>
          <div>Answer Relevance: {formatMetric(run.summaryMetrics.answerRelevance)}</div>
          <div>Abstention Precision: {formatMetric(run.summaryMetrics.abstentionPrecision)}</div>
          <div>Abstention Recall: {formatMetric(run.summaryMetrics.abstentionRecall)}</div>
          <div>Citation Precision: {formatMetric(run.summaryMetrics.citationPrecision)}</div>
          <div>Citation Recall: {formatMetric(run.summaryMetrics.citationRecall)}</div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="text-base font-medium text-slate-900">
          Per-Case Results ({run.results.length})
        </h2>
        <div className="space-y-4">
          {run.results.map((item, idx) => (
            <div key={item.id} className="rounded-lg border border-slate-200 p-4 text-sm space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-slate-900">
                  Case #{idx + 1}: {item.question}
                </span>
                <span className="text-xs text-slate-600">
                  Expected abstain: {String(item.shouldAbstain)} · Actual:{' '}
                  {String(item.abstained)} · Retrieved chunks: {item.retrievedChunkCount}
                </span>
              </div>

              {item.errorMessage && (
                <div className="rounded bg-red-50 p-2 text-xs text-red-700">
                  Error: {item.errorMessage}
                </div>
              )}

              {item.generatedAnswer && (
                <p className="text-xs text-slate-800 whitespace-pre-wrap bg-slate-50 p-2.5 rounded">
                  {item.generatedAnswer}
                </p>
              )}

              <div className="grid gap-2 sm:grid-cols-3 text-xs text-slate-600">
                <div>
                  MRR: {formatMetric(item.retrievalMetrics.reciprocalRank)}
                </div>
                <div>
                  Faithfulness: {formatMetric(item.answerMetrics.faithfulness)}
                </div>
                <div>
                  Citation Precision: {formatMetric(item.citationMetrics.citationPrecision)}
                </div>
              </div>

              {item.rawEvaluatorOutput && (
                <details className="text-xs text-slate-600">
                  <summary className="cursor-pointer underline">Raw Evaluator Output</summary>
                  <pre className="mt-2 overflow-x-auto rounded bg-slate-50 p-2">
                    {JSON.stringify(item.rawEvaluatorOutput, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
