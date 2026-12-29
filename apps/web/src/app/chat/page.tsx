'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  CitationDto,
  ConversationDto,
  KnowledgeBaseDto,
  MessageDto,
  QueryTraceDto,
  RetrievalMethod,
} from '@research-intelligence/shared';
import { apiClient } from '@/lib/api';

export default function ChatPage() {
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBaseDto[]>([]);
  const [activeKbId, setActiveKbId] = useState<string>('');
  const [conversations, setConversations] = useState<ConversationDto[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string>('');
  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [activeTrace, setActiveTrace] = useState<QueryTraceDto | null>(null);
  const [selectedCitation, setSelectedCitation] = useState<CitationDto | null>(null);

  const [question, setQuestion] = useState('');
  const [retrievalMethod, setRetrievalMethod] = useState<RetrievalMethod>(RetrievalMethod.Hybrid);
  const [topK, setTopK] = useState<number>(6);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const loadConversations = useCallback(async (kbId: string) => {
    if (!kbId) return;
    try {
      const list = await apiClient.listConversations(kbId);
      setConversations(list);
      if (list.length > 0) {
        setActiveConversationId((prev) => prev || list[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversations');
    }
  }, []);

  useEffect(() => {
    if (activeKbId) {
      void loadConversations(activeKbId);
    }
  }, [activeKbId, loadConversations]);

  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      setActiveTrace(null);
      return;
    }

    apiClient
      .getConversation(activeConversationId)
      .then(async (conv) => {
        setMessages(conv.messages);
        const lastAssistant = [...conv.messages]
          .reverse()
          .find((m) => m.role === 'assistant' && m.queryTraceId);
        if (lastAssistant?.queryTraceId) {
          const trace = await apiClient.getTrace(lastAssistant.queryTraceId);
          setActiveTrace(trace);
        } else {
          setActiveTrace(null);
        }
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load conversation'),
      );
  }, [activeConversationId]);

  async function handleNewConversation() {
    if (!activeKbId) return;
    setError(null);
    try {
      const created = await apiClient.createConversation(activeKbId);
      setConversations((prev) => [created, ...prev]);
      setActiveConversationId(created.id);
      setMessages([]);
      setActiveTrace(null);
      setSelectedCitation(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create conversation');
    }
  }

  async function handleAsk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeKbId || !question.trim()) return;

    setSending(true);
    setError(null);
    setSelectedCitation(null);

    try {
      let convId = activeConversationId;
      if (!convId) {
        const created = await apiClient.createConversation(activeKbId);
        setConversations((prev) => [created, ...prev]);
        setActiveConversationId(created.id);
        convId = created.id;
      }

      const response = await apiClient.askQuestion(convId, question.trim(), topK, retrievalMethod);
      setMessages((prev) => [...prev, response.userMessage, response.assistantMessage]);
      setActiveTrace(response.trace);
      setQuestion('');
      await loadConversations(activeKbId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate answer');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Chat & Diagnostics</h1>
          <p className="text-sm text-slate-600">
            Ask questions grounded in your indexed documents and inspect source citations.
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

      <div className="grid gap-6 lg:grid-cols-12">
        <aside className="lg:col-span-3 rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-slate-900">Conversations</h2>
            <button
              type="button"
              onClick={handleNewConversation}
              className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
            >
              + New
            </button>
          </div>
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-500">No conversations yet.</p>
          ) : (
            <ul className="space-y-1">
              {conversations.map((conv) => (
                <li key={conv.id}>
                  <button
                    type="button"
                    onClick={() => setActiveConversationId(conv.id)}
                    className={`w-full text-left rounded-md px-2.5 py-2 text-xs truncate ${
                      conv.id === activeConversationId
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {conv.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between min-h-[520px]">
          <div className="space-y-4 overflow-y-auto max-h-[440px] pr-1">
            {messages.length === 0 ? (
              <p className="text-sm text-slate-500">
                Ask a question about your uploaded documents to start.
              </p>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg p-3 text-sm ${
                    msg.role === 'user'
                      ? 'bg-slate-900 text-white ml-8'
                      : 'bg-slate-50 border border-slate-200 text-slate-900 mr-4'
                  }`}
                >
                  {msg.role === 'assistant' && msg.abstained && (
                    <div className="mb-2 inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                      Insufficient evidence in knowledge base
                    </div>
                  )}
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-3 pt-2 border-t border-slate-200 flex flex-wrap gap-1.5">
                      {msg.citations.map((cit) => (
                        <button
                          key={cit.citationKey}
                          type="button"
                          onClick={() => setSelectedCitation(cit)}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          [{cit.citationKey}] {cit.documentTitle}
                          {cit.pageNumber !== null ? ` p.${cit.pageNumber}` : ''}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAsk} className="mt-4 pt-3 border-t border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <label htmlFor="retrieval-method" className="font-medium">
                Retrieval:
              </label>
              <select
                id="retrieval-method"
                value={retrievalMethod}
                onChange={(e) => setRetrievalMethod(e.target.value as RetrievalMethod)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
              >
                <option value={RetrievalMethod.BM25}>BM25 (Keyword)</option>
                <option value={RetrievalMethod.Dense}>Dense (Vector)</option>
                <option value={RetrievalMethod.Hybrid}>Hybrid (RRF)</option>
                <option value={RetrievalMethod.HybridRerank}>Hybrid + Rerank</option>
              </select>
              <label htmlFor="top-k" className="font-medium ml-2">
                Top K:
              </label>
              <select
                id="top-k"
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
              >
                <option value={3}>3</option>
                <option value={6}>6</option>
                <option value={10}>10</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a question about your documents..."
                required
                className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !activeKbId || !question.trim()}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {sending ? 'Thinking...' : 'Ask'}
              </button>
            </div>
          </form>
        </section>

        <aside className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-4 space-y-4 overflow-y-auto max-h-[560px]">
          <h2 className="text-sm font-medium text-slate-900">Source Passages & Trace</h2>

          {selectedCitation && (
            <div className="rounded-lg border border-slate-300 bg-slate-50 p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900">
                  Selected Citation [{selectedCitation.citationKey}]
                </span>
                <Link
                  href={`/documents/${selectedCitation.documentId}`}
                  className="text-slate-900 underline"
                >
                  Open Document
                </Link>
              </div>
              <div className="text-slate-600">
                {selectedCitation.documentTitle}
                {selectedCitation.pageNumber !== null
                  ? ` · Page ${selectedCitation.pageNumber}`
                  : ''}
                {selectedCitation.sectionTitle ? ` · ${selectedCitation.sectionTitle}` : ''}
              </div>
              <p className="text-slate-800 whitespace-pre-wrap">{selectedCitation.excerpt}</p>
            </div>
          )}

          {!activeTrace ? (
            <p className="text-xs text-slate-500">
              No query trace selected yet. Ask a question to inspect retrieved chunks and live
              diagnostics.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-900">Pipeline & Retrieval</span>
                <Link
                  href={`/traces/${activeTrace.id}`}
                  className="text-slate-900 underline font-medium"
                >
                  Full Trace
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-md bg-slate-50 p-2.5 text-slate-700">
                <div>
                  <span className="text-slate-500">Method:</span> {activeTrace.retrievalMethod}
                </div>
                <div>
                  <span className="text-slate-500">Retrieved / Context:</span>{' '}
                  {activeTrace.retrievedChunks.length} / {activeTrace.finalContextChunkIds.length}
                </div>
                <div>
                  <span className="text-slate-500">Model:</span> {activeTrace.modelName}
                </div>
                <div>
                  <span className="text-slate-500">Prompt:</span> {activeTrace.promptVersion}
                </div>
              </div>

              <div className="rounded-md bg-slate-50 p-2.5 space-y-1 text-slate-700">
                <div className="font-medium text-slate-900">Stage Timings</div>
                <div className="grid grid-cols-2 gap-1">
                  <div>
                    Query embed:{' '}
                    {activeTrace.timings.queryEmbeddingMs !== null
                      ? `${activeTrace.timings.queryEmbeddingMs} ms`
                      : 'Not available'}
                  </div>
                  <div>
                    Search:{' '}
                    {activeTrace.timings.searchMs !== null
                      ? `${activeTrace.timings.searchMs} ms`
                      : 'Not available'}
                  </div>
                  <div>
                    Reranking:{' '}
                    {activeTrace.timings.rerankingMs !== null
                      ? `${activeTrace.timings.rerankingMs} ms`
                      : 'Not available'}
                  </div>
                  <div>
                    Context:{' '}
                    {activeTrace.timings.contextAssemblyMs !== null
                      ? `${activeTrace.timings.contextAssemblyMs} ms`
                      : 'Not available'}
                  </div>
                  <div>
                    LLM:{' '}
                    {activeTrace.timings.llmGenerationMs !== null
                      ? `${activeTrace.timings.llmGenerationMs} ms`
                      : 'Not available'}
                  </div>
                  <div className="font-medium">Total: {activeTrace.timings.totalMs} ms</div>
                </div>
              </div>

              <div className="rounded-md bg-slate-50 p-2.5 space-y-1 text-slate-700">
                <div className="font-medium text-slate-900">Token Usage</div>
                <div>
                  Input:{' '}
                  {activeTrace.tokenUsage?.inputTokens !== null &&
                  activeTrace.tokenUsage?.inputTokens !== undefined
                    ? activeTrace.tokenUsage.inputTokens
                    : 'Not available'}{' '}
                  · Output:{' '}
                  {activeTrace.tokenUsage?.outputTokens !== null &&
                  activeTrace.tokenUsage?.outputTokens !== undefined
                    ? activeTrace.tokenUsage.outputTokens
                    : 'Not available'}{' '}
                  · Total:{' '}
                  {activeTrace.tokenUsage?.totalTokens !== null &&
                  activeTrace.tokenUsage?.totalTokens !== undefined
                    ? activeTrace.tokenUsage.totalTokens
                    : 'Not available'}
                </div>
              </div>

              <div className="rounded-md border border-slate-200 p-2.5 space-y-1 text-slate-600">
                <div className="font-medium text-slate-900">Evaluation Metrics (Live Query)</div>
                <div>Precision@K / MRR / MAP: Not evaluated (requires benchmark labels)</div>
                <div>Faithfulness / Answer Relevance: Not evaluated</div>
              </div>

              <div className="space-y-2">
                <h3 className="font-medium text-slate-900">
                  Retrieved Passages ({activeTrace.retrievedChunks.length})
                </h3>
                {activeTrace.retrievedChunks.length === 0 ? (
                  <p className="text-slate-500">No matching passages found.</p>
                ) : (
                  activeTrace.retrievedChunks.map((chunk, idx) => (
                    <div key={chunk.chunkId} className="rounded-md border border-slate-200 p-2.5">
                      <div className="flex items-center justify-between text-slate-500">
                        <span className="font-medium text-slate-800">
                          [C{idx + 1}] {chunk.documentTitle}
                        </span>
                        <span>
                          {chunk.scoreType}: {chunk.score.toFixed(4)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-slate-500">
                        {chunk.pageNumber !== null ? `Page ${chunk.pageNumber}` : 'Page N/A'}
                        {chunk.sectionTitle ? ` · ${chunk.sectionTitle}` : ''} ·{' '}
                        <Link href={`/documents/${chunk.documentId}`} className="underline">
                          Inspect
                        </Link>
                      </div>
                      <p className="mt-1.5 text-slate-800 whitespace-pre-wrap">{chunk.text}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
