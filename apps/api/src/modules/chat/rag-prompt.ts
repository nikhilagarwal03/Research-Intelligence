import { CitationDto, RetrievedChunkDto } from '@research-intelligence/shared';

export const RAG_PROMPT_VERSION = 'rag-v1';
export const INSUFFICIENT_EVIDENCE_PREFIX = 'INSUFFICIENT_EVIDENCE:';

export function buildRagSystemPrompt(): string {
  return [
    'You are Research Intelligence, a strict document-grounded research assistant.',
    'Answer the user question using ONLY the numbered context passages provided below.',
    'Do NOT use outside knowledge, assumptions, or unverified facts.',
    'Every factual claim must include inline citations matching the passage key, such as [C1] or [C2].',
    `If the provided context does not contain enough evidence to answer the question, start your response with "${INSUFFICIENT_EVIDENCE_PREFIX}" followed by a clear explanation of what evidence is missing.`,
  ].join('\n');
}

export function buildRagContextBlock(chunks: RetrievedChunkDto[]): string {
  return chunks
    .map((chunk, index) => {
      const key = `C${index + 1}`;
      const locationParts: string[] = [];
      if (chunk.pageNumber !== null) locationParts.push(`Page ${chunk.pageNumber}`);
      if (chunk.sectionTitle) locationParts.push(`Section: ${chunk.sectionTitle}`);
      const location = locationParts.length > 0 ? ` (${locationParts.join(', ')})` : '';
      return `[${key}] Source: "${chunk.documentTitle}"${location}\n${chunk.text}`;
    })
    .join('\n\n---\n\n');
}

export function parseRagAnswer(
  rawAnswer: string,
  contextChunks: RetrievedChunkDto[],
): { answer: string; abstained: boolean; citations: CitationDto[] } {
  const trimmed = rawAnswer.trim();
  const abstained = trimmed.toUpperCase().startsWith(INSUFFICIENT_EVIDENCE_PREFIX);
  const cleanAnswer = abstained
    ? trimmed.slice(INSUFFICIENT_EVIDENCE_PREFIX.length).trim()
    : trimmed;

  if (abstained) {
    return {
      answer:
        cleanAnswer ||
        'The selected knowledge base does not contain enough evidence to answer this question.',
      abstained: true,
      citations: [],
    };
  }

  const seenKeys = new Set<string>();
  const citations: CitationDto[] = [];
  const regex = /\[C(\d+)\]/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(cleanAnswer)) !== null) {
    const index = Number(match[1]) - 1;
    const key = `C${match[1]}`;
    if (index < 0 || index >= contextChunks.length || seenKeys.has(key)) {
      continue;
    }

    seenKeys.add(key);
    const chunk = contextChunks[index];
    citations.push({
      citationKey: key,
      chunkId: chunk.chunkId,
      documentId: chunk.documentId,
      documentTitle: chunk.documentTitle,
      pageNumber: chunk.pageNumber,
      sectionTitle: chunk.sectionTitle,
      excerpt: chunk.text.slice(0, 240),
    });
  }

  return {
    answer: cleanAnswer,
    abstained: false,
    citations,
  };
}
