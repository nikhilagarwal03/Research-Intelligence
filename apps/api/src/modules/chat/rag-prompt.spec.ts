import { RetrievedChunkDto } from '@research-intelligence/shared';
import { parseRagAnswer } from './rag-prompt';

const CHUNKS: RetrievedChunkDto[] = [
  {
    chunkId: 'chunk-1',
    documentId: 'doc-1',
    documentTitle: 'Attention Paper',
    chunkOrder: 0,
    text: 'Transformers rely on self-attention mechanisms.',
    pageNumber: 2,
    sectionTitle: 'Architecture',
    score: 0.91,
    scoreType: 'cosine_similarity',
  },
  {
    chunkId: 'chunk-2',
    documentId: 'doc-2',
    documentTitle: 'BERT Paper',
    chunkOrder: 1,
    text: 'BERT uses masked language modeling.',
    pageNumber: 4,
    sectionTitle: 'Pre-training',
    score: 0.85,
    scoreType: 'cosine_similarity',
  },
];

describe('rag-prompt', () => {
  it('maps valid inline citation keys to unique source chunks', () => {
    const parsed = parseRagAnswer(
      'Transformers use self-attention [C1] and BERT uses MLM [C2] [C1] [C99].',
      CHUNKS,
    );

    expect(parsed.abstained).toBe(false);
    expect(parsed.citations).toHaveLength(2);
    expect(parsed.citations[0]).toMatchObject({
      citationKey: 'C1',
      chunkId: 'chunk-1',
      documentId: 'doc-1',
      pageNumber: 2,
    });
    expect(parsed.citations[1]).toMatchObject({
      citationKey: 'C2',
      chunkId: 'chunk-2',
      documentId: 'doc-2',
      pageNumber: 4,
    });
  });

  it('detects insufficient evidence abstention and clears citations', () => {
    const parsed = parseRagAnswer(
      'INSUFFICIENT_EVIDENCE: The context does not mention training cost.',
      CHUNKS,
    );

    expect(parsed.abstained).toBe(true);
    expect(parsed.citations).toEqual([]);
    expect(parsed.answer).toBe('The context does not mention training cost.');
  });
});
