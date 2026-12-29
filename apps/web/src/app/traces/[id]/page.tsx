'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { QueryTraceDto } from '@research-intelligence/shared';
import { apiClient } from '@/lib/api';

function formatMs(value: number | null | undefined): string {
  return value !== null && value !== undefined ? `${value} ms` : 'Not available';
}

function formatTokens(value: number | null | undefined): string {
  return value !== null && value !== undefined ? String(value) : 'Not available';
}

export default function TraceDetailsPage() {
  const params = useParams<{ id: string }>();
  const [trace, setTrace] = useState<QueryTraceDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!params.id) return;
    setLoading(true);
    apiClient
      .getTrace(params.id)
      .then(setTrace)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load query trace'))
      .finally(() => setLoading(false));
  }, [params.id]);

  if (loading) {
    return <p className="text-sm text-slate-600">Loading query trace...</p>;
  }

  if (error || !trace) {
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error ?? 'Query trace not found'}
        </div>
        <Link href="/chat" className="text-sm text-slate-900 underline">
          Back to Chat
        </Link>
      </div>
    );
  }

  const finalSet = new Set(trace.finalContextChunkIds);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/chat" className="text-sm text-slate-600 hover:underline">
          ← Back to Chat
        </Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Query Trace</h1>
        <p className="text-xs text-slate-500">
          Trace ID: {trace.id} · {new Date(trace.createdAt).toLocaleString()}
        </p>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-2 text-sm">
        <h2 className="font-medium text-slate-900">Question & Answer</h2>
        <p className="text-slate-700">
          <span className="font-medium">Question:</span> {trace.originalQuestion}
        </p>
        <p className="text-slate-700 whitespace-pre-wrap">
          <span className="font-medium">Answer:</span> {trace.answer}
        </p>
        {trace.abstained && (
          <span className="inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
            Abstained (Insufficient Evidence)
          </span>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm space-y-2">
          <h2 className="font-medium text-slate-900">Configuration & Stage Timings</h2>
          <div className="grid grid-cols-2 gap-2 text-slate-700">
            <div>Method: {trace.retrievalMethod}</div>
            <div>Top K: {trace.topK}</div>
            <div>Model: {trace.modelName}</div>
            <div>Prompt: {trace.promptVersion}</div>
            <div>Query Embedding: {formatMs(trace.timings.queryEmbeddingMs)}</div>
            <div>Search: {formatMs(trace.timings.searchMs)}</div>
            <div>Reranking: {formatMs(trace.timings.rerankingMs)}</div>
            <div>Context Assembly: {formatMs(trace.timings.contextAssemblyMs)}</div>
            <div>LLM Generation: {formatMs(trace.timings.llmGenerationMs)}</div>
            <div className="font-medium">Total: {formatMs(trace.timings.totalMs)}</div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm space-y-2">
          <h2 className="font-medium text-slate-900">Token Usage & Evaluation Status</h2>
          <div className="space-y-1 text-slate-700">
            <div>Input Tokens: {formatTokens(trace.tokenUsage?.inputTokens)}</div>
            <div>Output Tokens: {formatTokens(trace.tokenUsage?.outputTokens)}</div>
            <div>Total Tokens: {formatTokens(trace.tokenUsage?.totalTokens)}</div>
          </div>
          <div className="pt-2 border-t border-slate-200 text-xs text-slate-600 space-y-1">
            <div>Retrieval Evaluation (Precision@K, MRR, MAP): Not evaluated</div>
            <div>Answer Evaluation (Faithfulness, Answer Relevance): Not evaluated</div>
            <div>Citation Evaluation (Precision, Recall): Not evaluated</div>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
        <h2 className="text-base font-medium text-slate-900">
          Retrieved Chunks ({trace.retrievedChunks.length}) · Selected for Context (
          {trace.finalContextChunkIds.length})
        </h2>
        <div className="space-y-3">
          {trace.retrievedChunks.map((chunk, idx) => (
            <div key={chunk.chunkId} className="rounded-lg border border-slate-200 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span className="font-medium text-slate-900">
                  [C{idx + 1}] {chunk.documentTitle}{' '}
                  {finalSet.has(chunk.chunkId) ? '(Selected for LLM Context)' : ''}
                </span>
                <span>
                  {chunk.scoreType}: {chunk.score.toFixed(4)}
                </span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-slate-800">{chunk.text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
