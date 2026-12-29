import {
  computeAbstentionQuality,
  computeAveragePrecision,
  computeCitationMetrics,
  computeContextRecall,
  computePrecisionAtK,
  computeReciprocalRank,
  makeMetric,
} from './metrics-calculator';

describe('metrics-calculator', () => {
  it('computes Precision@K, MRR, MAP, and Context Recall accurately', () => {
    const retrieved = ['c1', 'c2', 'c3', 'c4'];
    const relevant = ['c2', 'c4'];

    expect(computePrecisionAtK(retrieved, relevant, 4)).toBe(0.5);
    expect(computePrecisionAtK(retrieved, relevant, 2)).toBe(0.5);
    expect(computeReciprocalRank(retrieved, relevant)).toBe(0.5); // first relevant at rank 2
    // AP: (1/2 + 2/4) / 2 = 0.5
    expect(computeAveragePrecision(retrieved, relevant)).toBe(0.5);
    expect(computeContextRecall(retrieved, relevant)).toBe(1);
  });

  it('returns null (not_available) when reference labels are missing', () => {
    expect(computePrecisionAtK(['c1'], [], 5)).toBeNull();
    expect(computeReciprocalRank(['c1'], [])).toBeNull();
    expect(computeAveragePrecision(['c1'], [])).toBeNull();
    expect(computeContextRecall(['c1'], [])).toBeNull();
    expect(makeMetric(null).status).toBe('not_available');
  });

  it('computes citation precision and recall against labelled chunks', () => {
    const res = computeCitationMetrics({
      citations: [
        {
          citationKey: 'C1',
          chunkId: 'c1',
          documentId: 'd1',
          documentTitle: 'Doc 1',
          pageNumber: 1,
          sectionTitle: null,
          excerpt: 'Evidence 1',
        },
        {
          citationKey: 'C2',
          chunkId: 'c9',
          documentId: 'd2',
          documentTitle: 'Doc 2',
          pageNumber: 2,
          sectionTitle: null,
          excerpt: 'Unrelated',
        },
      ],
      relevantDocumentIds: [],
      relevantChunkIds: ['c1', 'c2'],
      expectedCitations: [],
    });

    expect(res.precision).toBe(0.5);
    expect(res.recall).toBe(0.5);
  });

  it('computes abstention precision, recall, and answer coverage', () => {
    const quality = computeAbstentionQuality([
      { shouldAbstain: false, abstained: false },
      { shouldAbstain: false, abstained: true },
      { shouldAbstain: true, abstained: true },
      { shouldAbstain: true, abstained: false },
    ]);

    expect(quality.abstentionPrecision).toBe(0.5);
    expect(quality.abstentionRecall).toBe(0.5);
    expect(quality.answerCoverage).toBe(0.5);
  });
});
