'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  DocumentStatus,
  DocumentSummaryDto,
  KnowledgeBaseDto,
  SupportedFileType,
} from '@research-intelligence/shared';
import { apiClient } from '@/lib/api';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function KnowledgeBasePage() {
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBaseDto[]>([]);
  const [activeKbId, setActiveKbId] = useState<string>('');
  const [documents, setDocuments] = useState<DocumentSummaryDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | ''>('');
  const [fileTypeFilter, setFileTypeFilter] = useState<SupportedFileType | ''>('');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .listKnowledgeBases()
      .then((kbs) => {
        setKnowledgeBases(kbs);
        if (kbs.length > 0) {
          setActiveKbId(kbs[0].id);
        }
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load knowledge bases'),
      );
  }, []);

  const loadDocuments = useCallback(async () => {
    if (!activeKbId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.listDocuments(activeKbId, {
        search: search.trim() || undefined,
        status: statusFilter,
        fileType: fileTypeFilter,
        page,
        pageSize: 10,
      });
      setDocuments(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  }, [activeKbId, fileTypeFilter, page, search, statusFilter]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeKbId || !selectedFile) return;

    setUploading(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const created = await apiClient.uploadDocument(activeKbId, selectedFile, customTitle);
      setSuccessMessage(`Uploaded "${created.title}" (${created.status}).`);
      setSelectedFile(null);
      setCustomTitle('');
      const fileInput = document.getElementById('document-file-input') as HTMLInputElement | null;
      if (fileInput) fileInput.value = '';
      setPage(1);
      await loadDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload document');
    } finally {
      setUploading(false);
    }
  }

  async function handleReprocess(doc: DocumentSummaryDto) {
    setError(null);
    setSuccessMessage(null);
    try {
      const updated = await apiClient.reprocessDocument(doc.id);
      setSuccessMessage(`Queued "${updated.title}" for reprocessing.`);
      await loadDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reprocess document');
    }
  }

  async function handleDelete(doc: DocumentSummaryDto) {
    if (!window.confirm(`Delete "${doc.title}"? This removes the stored file and record.`)) {
      return;
    }
    setError(null);
    setSuccessMessage(null);
    try {
      await apiClient.deleteDocument(doc.id);
      setSuccessMessage(`Deleted "${doc.title}".`);
      await loadDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Knowledge Base</h1>
          <p className="text-sm text-slate-600">
            Upload, search, inspect, and manage your research documents (PDF, DOCX, Markdown, TXT).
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

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-medium text-slate-900">Upload Document</h2>
        <form onSubmit={handleUpload} className="mt-4 grid gap-4 md:grid-cols-3 md:items-end">
          <div>
            <label
              htmlFor="document-file-input"
              className="block text-sm font-medium text-slate-700"
            >
              File (PDF, DOCX, MD, TXT)
            </label>
            <input
              id="document-file-input"
              type="file"
              accept=".pdf,.docx,.md,.markdown,.txt"
              required
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-slate-50 file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-slate-100"
            />
          </div>
          <div>
            <label htmlFor="document-title" className="block text-sm font-medium text-slate-700">
              Title (optional)
            </label>
            <input
              id="document-title"
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Defaults to file name"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={uploading || !selectedFile || !activeKbId}
              className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {uploading ? 'Uploading...' : 'Upload Document'}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-medium text-slate-900">Documents ({total})</h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search title, file name, author..."
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-900 focus:outline-none"
            />
            <select
              value={fileTypeFilter}
              onChange={(e) => {
                setFileTypeFilter(e.target.value as SupportedFileType | '');
                setPage(1);
              }}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="">All types</option>
              <option value={SupportedFileType.PDF}>PDF</option>
              <option value={SupportedFileType.DOCX}>DOCX</option>
              <option value={SupportedFileType.MARKDOWN}>Markdown</option>
              <option value={SupportedFileType.TXT}>TXT</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as DocumentStatus | '');
                setPage(1);
              }}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="">All statuses</option>
              {Object.values(DocumentStatus).map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <p className="py-6 text-sm text-slate-600">Loading documents...</p>
        ) : documents.length === 0 ? (
          <p className="py-6 text-sm text-slate-600">
            No documents found. Upload a supported file above to get started.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Title</th>
                  <th className="py-2 pr-4">Type</th>
                  <th className="py-2 pr-4">Size</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Chunks</th>
                  <th className="py-2 pr-4">Uploaded</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4">
                      <Link
                        href={`/documents/${doc.id}`}
                        className="font-medium text-slate-900 hover:underline"
                      >
                        {doc.title}
                      </Link>
                      <div className="text-xs text-slate-500">{doc.originalFileName}</div>
                    </td>
                    <td className="py-3 pr-4 uppercase text-slate-700">{doc.fileType}</td>
                    <td className="py-3 pr-4 text-slate-700">{formatBytes(doc.fileSize)}</td>
                    <td className="py-3 pr-4">
                      <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-800">
                        {doc.status}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-slate-700">{doc.chunkCount}</td>
                    <td className="py-3 pr-4 text-slate-600">
                      {new Date(doc.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 text-right space-x-3">
                      <Link
                        href={`/documents/${doc.id}`}
                        className="text-slate-700 hover:text-slate-900 underline"
                      >
                        Details
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleReprocess(doc)}
                        className="text-slate-700 hover:text-slate-900 underline"
                      >
                        Reprocess
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(doc)}
                        className="text-red-600 hover:text-red-800"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 text-sm text-slate-600">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="space-x-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
