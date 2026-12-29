'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  EvaluationDatasetDto,
  EvaluationRunDto,
  KnowledgeBaseDto,
  MetricScoreDto,
  QuestionType,
  RetrievalMethod,
} from '@research-intelligence/shared';
import { apiClient } from '@/lib/api';

function formatMetric(metric: MetricScoreDto | undefined): string {
  if (!metric) return 'Not available';
  if (metric.status === 'not_evaluated') return 'Not evaluated';
  if (metric.status === 'not_available' || metric.value === null) return 'Not available';
  return metric.value.toFixed(3);
}

const SAMPLE_CASES_JSON = JSON.stringify(
  [
    {
      question: 'What are the main findings of the uploaded paper?',
      questionType: 'factual',
      expectedAnswer: '',
      relevantDocumentIds: [],
      relevantChunkIds: [],
      shouldAbstain: false,
    },
    {
      question: 'What is the stock price of Acme Corp in 2099?',
      questionType: 'unanswerable',
      expectedAnswer: '',
      relevantDocumentIds: [],
      relevantChunkIds: [],
      shouldAbstain: true,
    },
  ],
  null,
  2,
);

export default function EvaluationPage() {
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBaseDto[]>([]);
  const [activeKbId, setActiveKbId] = useState('');
  const [datasets, setDatasets] = useState<EvaluationDatasetDto[]>([]);
  const [runs, setRuns] = useState<EvaluationRunDto[]>([]);

  // Dataset creation form
  const [dsName, setDsName] = useState('');
  const [dsVersion, setDsVersion] = useState('v1');
  const [dsDescription, setDsDescription] = useState('');
  const [dsCasesJson, setDsCasesJson] = useState(SAMPLE_CASES_JSON);
  const [creatingDs, setCreatingDs] = useState(false);

  // Run benchmark form
  const [selectedDatasetId, setSelectedDatasetId] = useState('');
  const [retrievalMethod, setRetrievalMethod] = useState<RetrievalMethod>(RetrievalMethod.Hybrid);
  const [topK, setTopK] = useState(6);
  const [runModelEvaluators, setRunModelEvaluators] = useState(false);
  const [runningBenchmark, setRunningBenchmark] = useState(false);

  // Comparison
  const [selectedRunIds, setSelectedRunIds] = useState<string[]>([]);
  const [comparedRuns, setComparedRuns] = useState<EvaluationRunDto[] | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [kbs, dsList, runList] = await Promise.all([
        apiClient.listKnowledgeBases(),
        apiClient.listEvaluationDatasets(),
        apiClient.listEvaluationRuns(),
      ]);
      setKnowledgeBases(kbs);
      if (kbs.length > 0) setActiveKbId((prev) => prev || kbs[0].id);
      setDatasets(dsList);
      if (dsList.length > 0) setSelectedDatasetId((prev) => prev || dsList[0].id);
      setRuns(runList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load evaluation data');
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleCreateDataset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeKbId) return;
    setError(null);
    setSuccessMessage(null);
    setCreatingDs(true);

    try {
      const parsedCases = JSON.parse(dsCasesJson) as Array<{
        question: string;
        questionType: QuestionType;
        expectedAnswer?: string;
        relevantDocumentIds?: string[];
        relevantChunkIds?: string[];
        expectedCitations?: string[];
        shouldAbstain: boolean;
      }>;

      const created = await apiClient.createEvaluationDataset({
        knowledgeBaseId: activeKbId,
        name: dsName,
        version: dsVersion,
        description: dsDescription || undefined,
        cases: parsedCases,
      });

      setSuccessMessage(`Created dataset "${created.name}" (${created.version}).`);
      setDsName('');
      setDsDescription('');
      setSelectedDatasetId(created.id);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create dataset');
    } finally {
      setCreatingDs(false);
    }
  }

  async function handleRunBenchmark(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedDatasetId) return;
    setError(null);
    setSuccessMessage(null);
    setRunningBenchmark(true);

    try {
      const run = await apiClient.startEvaluationRun({
        datasetId: selectedDatasetId,
        retrievalMethod,
        topK,
        runModelEvaluators,
      });
      setSuccessMessage(
        `Benchmark run completed (${run.retrievalMethod}, ${run.datasetSize} cases).`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run benchmark');
    } finally {
      setRunningBenchmark(false);
    }
  }

  function toggleRunSelection(runId: string) {
    setSelectedRunIds((prev) =>
      prev.includes(runId) ? prev.filter((id) => id !== runId) : [...prev, runId],
    );
  }

  async function handleCompare() {
    if (selectedRunIds.length < 2) return;
    setError(null);
    try {
      const result = await apiClient.compareEvaluationRuns(selectedRunIds);
      setComparedRuns(result);
    } catch (err) {
      setComparedRuns(null);
      setError(err instanceof Error ? err.message : 'Failed to compare runs');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Evaluation Dashboard</h1>
          <p className="text-sm text-slate-600">
            Create versioned benchmark datasets, run retrieval evaluations, and compare
            configurations on the same dataset version.
          </p>
        </div>
        {knowledgeBases.length > 0 && (
          <div className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700">
            Active KB:{' '}
            <span className="font-medium">
              {knowledgeBases.find((kb) => kb.id === activeKbId)?.name ?? 'Default'}
            </span>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {successMessage && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {successMessage}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-medium text-slate-900">Create Benchmark Dataset</h2>
          <form onSubmit={handleCreateDataset} className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Dataset Name</label>
                <input
                  type="text"
                  required
                  value={dsName}
                  onChange={(e) => setDsName(e.target.value)}
                  placeholder="e.g. core-papers"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Version</label>
                <input
                  type="text"
                  required
                  value={dsVersion}
                  onChange={(e) => setDsVersion(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Description (optional)
              </label>
              <input
                type="text"
                value={dsDescription}
                onChange={(e) => setDsDescription(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Test Cases (JSON)</label>
              <textarea
                rows={7}
                value={dsCasesJson}
                onChange={(e) => setDsCasesJson(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 p-2 font-mono text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={creatingDs || !activeKbId}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {creatingDs ? 'Creating...' : 'Create Dataset'}
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-medium text-slate-900">Run Benchmark Evaluation</h2>
          <form onSubmit={handleRunBenchmark} className="space-y-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-700">Dataset</label>
              <select
                value={selectedDatasetId}
                onChange={(e) => setSelectedDatasetId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2"
              >
                {datasets.length === 0 ? (
                  <option value="">No datasets created yet</option>
                ) : (
                  datasets.map((ds) => (
                    <option key={ds.id} value={ds.id}>
                      {ds.name} ({ds.version}) — {ds.caseCount} cases
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Retrieval Method</label>
                <select
                  value={retrievalMethod}
                  onChange={(e) => setRetrievalMethod(e.target.value as RetrievalMethod)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2"
                >
                  <option value={RetrievalMethod.BM25}>BM25</option>
                  <option value={RetrievalMethod.Dense}>Dense</option>
                  <option value={RetrievalMethod.Hybrid}>Hybrid (RRF)</option>
                  <option value={RetrievalMethod.HybridRerank}>Hybrid + Reranking</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Top K</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={runModelEvaluators}
                onChange={(e) => setRunModelEvaluators(e.target.checked)}
              />
              Run model-assisted Faithfulness & Answer Relevance evaluators
            </label>
            <button
              type="submit"
              disabled={runningBenchmark || !selectedDatasetId}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {runningBenchmark ? 'Running Benchmark...' : 'Start Evaluation Run'}
            </button>
          </form>
        </section>
      </div>

      {comparedRuns && comparedRuns.length >= 2 && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-medium text-slate-900">
              Configuration Comparison ({comparedRuns[0].datasetName} {comparedRuns[0].datasetVersion})
            </h2>
            <button
              type="button"
              onClick={() => setComparedRuns(null)}
              className="text-xs text-slate-600 underline"
            >
              Close comparison
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="py-2 pr-4">Metric</th>
                  {comparedRuns.map((run) => (
                    <th key={run.id} className="py-2 pr-4">
                      {run.retrievalMethod} (topK={run.topK})
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-2 pr-4 font-medium">Precision@K (Deterministic)</td>
                  {comparedRuns.map((r) => (
                    <td key={r.id} className="py-2 pr-4">
                      {formatMetric(r.summaryMetrics.precisionAtK)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium">MRR (Deterministic)</td>
                  {comparedRuns.map((r) => (
                    <td key={r.id} className="py-2 pr-4">
                      {formatMetric(r.summaryMetrics.mrr)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium">MAP (Deterministic)</td>
                  {comparedRuns.map((r) => (
                    <td key={r.id} className="py-2 pr-4">
                      {formatMetric(r.summaryMetrics.map)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium">Context Recall (Deterministic)</td>
                  {comparedRuns.map((r) => (
                    <td key={r.id} className="py-2 pr-4">
                      {formatMetric(r.summaryMetrics.contextRecall)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium">Faithfulness (Model-assisted)</td>
                  {comparedRuns.map((r) => (
                    <td key={r.id} className="py-2 pr-4">
                      {formatMetric(r.summaryMetrics.faithfulness)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium">Answer Relevance (Model-assisted)</td>
                  {comparedRuns.map((r) => (
                    <td key={r.id} className="py-2 pr-4">
                      {formatMetric(r.summaryMetrics.answerRelevance)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium">Abstention Recall (Deterministic)</td>
                  {comparedRuns.map((r) => (
                    <td key={r.id} className="py-2 pr-4">
                      {formatMetric(r.summaryMetrics.abstentionRecall)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium">Citation Precision / Recall</td>
                  {comparedRuns.map((r) => (
                    <td key={r.id} className="py-2 pr-4">
                      {formatMetric(r.summaryMetrics.citationPrecision)} /{' '}
                      {formatMetric(r.summaryMetrics.citationRecall)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-medium">Avg Latency</td>
                  {comparedRuns.map((r) => (
                    <td key={r.id} className="py-2 pr-4">
                      {Math.round(r.operationalSummary.avgTotalMs)} ms
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-medium text-slate-900">Benchmark Run History ({runs.length})</h2>
          <button
            type="button"
            disabled={selectedRunIds.length < 2}
            onClick={handleCompare}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            Compare Selected ({selectedRunIds.length})
          </button>
        </div>

        {runs.length === 0 ? (
          <p className="text-sm text-slate-600">
            Not evaluated yet. Create a dataset and start a benchmark run above.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="py-2 pr-3">Compare</th>
                  <th className="py-2 pr-4">Dataset</th>
                  <th className="py-2 pr-4">Method</th>
                  <th className="py-2 pr-4">Models (Embed / LLM)</th>
                  <th className="py-2 pr-4">MRR</th>
                  <th className="py-2 pr-4">Faithfulness</th>
                  <th className="py-2 pr-4">Errors</th>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {runs.map((run) => (
                  <tr key={run.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3">
                      <input
                        type="checkbox"
                        checked={selectedRunIds.includes(run.id)}
                        onChange={() => toggleRunSelection(run.id)}
                      />
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">
                      {run.datasetName} ({run.datasetVersion})
                    </td>
                    <td className="py-2.5 pr-4">
                      {run.retrievalMethod} (topK={run.topK})
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600">
                      {run.embeddingModel} / {run.llmModel}
                    </td>
                    <td className="py-2.5 pr-4">{formatMetric(run.summaryMetrics.mrr)}</td>
                    <td className="py-2.5 pr-4">{formatMetric(run.summaryMetrics.faithfulness)}</td>
                    <td className="py-2.5 pr-4">{run.errorCount}</td>
                    <td className="py-2.5 pr-4 text-slate-600">
                      {new Date(run.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 text-right">
                      <Link
                        href={`/evaluation/runs/${run.id}`}
                        className="text-slate-900 underline"
                      >
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
