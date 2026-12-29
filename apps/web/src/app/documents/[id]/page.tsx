'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { DocumentDetailDto } from '@research-intelligence/shared';
import { apiClient } from '@/lib/api';

export default function DocumentDetailsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [doc, setDoc] = useState<DocumentDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [reprocessing, setReprocessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDetails = useCallback(async () => {
    if (!params.id) return;
    setLoading(true);
    setError(null);
    try {
      const details = await apiClient.getDocumentDetails(params.id);
      setDoc(details);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load document');
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  async function handleDownload() {
    if (!doc) return;
    try {
      await apiClient.downloadDocumentFile(doc.id, doc.originalFileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download original file');
    }
  }

  async function handleReprocess() {
    if (!doc) return;
    setReprocessing(true);
    setError(null);
    try {
      await apiClient.reprocessDocument(doc.id);
      await loadDetails();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reprocess document');
    } finally {
      setReprocessing(false);
    }
  }

  async function handleDelete() {
    if (!doc) return;
    if (!window.confirm(`Delete "${doc.title}"?`)) return;
    try {
      await apiClient.deleteDocument(doc.id);
      router.push('/knowledge-base');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document');
    }
  }

  if (loading) {
    return <p className="text-sm text-slate-600">Loading document details...</p>;
  }

  if (error || !doc) {
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error ?? 'Document not found'}
        </div>
        <Link href="/knowledge-base" className="text-sm text-slate-900 underline">
          Back to Knowledge Base
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/knowledge-base" className="text-sm text-slate-600 hover:underline">
            ← Back to Knowledge Base
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">{doc.title}</h1>
          <p className="text-sm text-slate-600">{doc.originalFileName}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReprocess}
            disabled={reprocessing}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {reprocessing ? 'Queuing...' : 'Reprocess'}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Download Original
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
          >
            Delete
          </button>
        </div>
      </div>

      <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-6 sm:grid-cols-2 lg:grid-cols-4 text-sm">
        <div>
          <div className="text-slate-500">Status</div>
          <div className="mt-1 font-medium text-slate-900">{doc.status}</div>
        </div>
        <div>
          <div className="text-slate-500">File Type</div>
          <div className="mt-1 font-medium uppercase text-slate-900">{doc.fileType}</div>
        </div>
        <div>
          <div className="text-slate-500">Page Count</div>
          <div className="mt-1 font-medium text-slate-900">{doc.pageCount ?? 'Not available'}</div>
        </div>
        <div>
          <div className="text-slate-500">Indexed Chunks</div>
          <div className="mt-1 font-medium text-slate-900">{doc.chunkCount}</div>
        </div>
      </section>

      {doc.errorMessage && (
        <section className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <h2 className="font-medium">Processing Error</h2>
          <p className="mt-1">{doc.errorMessage}</p>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-2">
        <h2 className="text-base font-medium text-slate-900">Extracted Metadata</h2>
        {doc.extractedMetadata ? (
          <pre className="overflow-x-auto rounded-md bg-slate-50 p-3 text-xs text-slate-800">
            {JSON.stringify(doc.extractedMetadata, null, 2)}
          </pre>
        ) : (
          <p className="text-sm text-slate-600">Not available.</p>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
        <h2 className="text-base font-medium text-slate-900">
          Active Chunks ({doc.chunks.length})
        </h2>
        {doc.chunks.length === 0 ? (
          <p className="text-sm text-slate-600">No active chunks indexed yet.</p>
        ) : (
          <div className="space-y-3 max-h-96 overflow-y-auto">
            {doc.chunks.map((chunk) => (
              <div key={chunk.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">Chunk #{chunk.chunkOrder + 1}</span>
                  <span>
                    {chunk.pageNumber !== null ? `Page ${chunk.pageNumber}` : 'Page N/A'}
                    {chunk.sectionTitle ? ` · ${chunk.sectionTitle}` : ''}
                    {chunk.charStart !== null && chunk.charEnd !== null
                      ? ` · chars ${chunk.charStart}–${chunk.charEnd}`
                      : ''}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-slate-800">{chunk.text}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-2">
        <h2 className="text-base font-medium text-slate-900">Extracted Text</h2>
        {doc.extractedText ? (
          <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-xs text-slate-800">
            {doc.extractedText}
          </pre>
        ) : (
          <p className="text-sm text-slate-600">Not available.</p>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-2">
        <h2 className="text-base font-medium text-slate-900">Processing History</h2>
        {doc.jobs.length === 0 ? (
          <p className="text-sm text-slate-600">No processing jobs recorded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {doc.jobs.map((job) => (
              <li key={job.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-medium">{job.status}</span> (attempt {job.attempt})
                  {job.errorMessage ? ` — ${job.errorMessage}` : ''}
                </span>
                <span className="text-xs text-slate-500">
                  {new Date(job.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
