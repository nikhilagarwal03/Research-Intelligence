import {
  CitationDto,
  MetricScoreDto,
  RetrievedChunkDto,
} from '@research-intelligence/shared';

export function makeMetric(
  value: number | null,
  method: MetricScoreDto['method'] = 'deterministic',
  evaluator: string | null = 'deterministic-ts-v1',
  promptVersion?: string | null,
): MetricScoreDto {
  if (value === null || Number.isNaN(value)) {
    return {
      value: null,
      status: 'not_available',
      method,
      evaluator,
      ...(promptVersion !== undefined ? { promptVersion } : {}),
    };
  }
  return {
    value: Math.round(value * 10000) / 10000,
    status: 'evaluated',
    method,
    evaluator,
    ...(promptVersion !== undefined ? { promptVersion } : {}),
  };
}

export function notEvaluatedMetric(
  method: MetricScoreDto['method'] = 'model_assisted',
): MetricScoreDto {
  return {
    value: null,
    status: 'not_evaluated',
    method,
    evaluator: null,
  };
}

export function computePrecisionAtK(
  retrievedIds: string[],
  relevantIds: string[],
  k: number,
): number | null {
  if (relevantIds.length === 0 || k <= 0) {
    return null;
  }
  const relevantSet = new Set(relevantIds);
  const topK = retrievedIds.slice(0, k);
  const hits = topK.filter((id) => relevantSet.has(id)).length;
  return hits / k;
}

export function computeReciprocalRank(
  retrievedIds: string[],
  relevantIds: string[],
): number | null {
  if (relevantIds.length === 0) {
    return null;
  }
  const relevantSet = new Set(relevantIds);
  for (let i = 0; i < retrievedIds.length; i++) {
    if (relevantSet.has(retrievedIds[i])) {
      return 1 / (i + 1);
    }
  }
  return 0;
}

export function computeAveragePrecision(
  retrievedIds: string[],
  relevantIds: string[],
): number | null {
  if (relevantIds.length === 0) {
    return null;
  }
  const relevantSet = new Set(relevantIds);
  let hits = 0;
  let sumPrecision = 0;

  for (let i = 0; i < retrievedIds.length; i++) {
    if (relevantSet.has(retrievedIds[i])) {
      hits += 1;
      sumPrecision += hits / (i + 1);
    }
  }

  return sumPrecision / relevantSet.size;
}

export function computeContextRecall(
  retrievedIds: string[],
  relevantIds: string[],
): number | null {
  if (relevantIds.length === 0) {
    return null;
  }
  const relevantSet = new Set(relevantIds);
  const retrievedSet = new Set(retrievedIds);
  let found = 0;
  for (const id of relevantSet) {
    if (retrievedSet.has(id)) {
      found += 1;
    }
  }
  return found / relevantSet.size;
}

export function computeCitationMetrics(params: {
  citations: CitationDto[];
  relevantDocumentIds: string[];
  relevantChunkIds: string[];
  expectedCitations: string[];
}): { precision: number | null; recall: number | null } {
  const hasChunkLabels = params.relevantChunkIds.length > 0;
  const hasDocLabels = params.relevantDocumentIds.length > 0;
  const hasTextLabels = params.expectedCitations.length > 0;

  if (!hasChunkLabels && !hasDocLabels && !hasTextLabels) {
    return { precision: null, recall: null };
  }

  const targetChunkSet = new Set(params.relevantChunkIds);
  const targetDocSet = new Set(params.relevantDocumentIds);

  const isCitationRelevant = (cit: CitationDto): boolean => {
    if (hasChunkLabels && targetChunkSet.has(cit.chunkId)) return true;
    if (hasDocLabels && targetDocSet.has(cit.documentId)) return true;
    if (hasTextLabels) {
      const excerptLower = cit.excerpt.toLowerCase();
      return params.expectedCitations.some((exp) =>
        excerptLower.includes(exp.toLowerCase().slice(0, 40)),
      );
    }
    return false;
  };

  const precision =
    params.citations.length === 0
      ? 0
      : params.citations.filter(isCitationRelevant).length / params.citations.length;

  let recall: number;
  if (hasChunkLabels) {
    const citedChunkIds = new Set(params.citations.map((c) => c.chunkId));
    const covered = params.relevantChunkIds.filter((id) => citedChunkIds.has(id)).length;
    recall = covered / params.relevantChunkIds.length;
  } else if (hasDocLabels) {
    const citedDocIds = new Set(params.citations.map((c) => c.documentId));
    const covered = params.relevantDocumentIds.filter((id) => citedDocIds.has(id)).length;
    recall = covered / params.relevantDocumentIds.length;
  } else {
    const citedText = params.citations.map((c) => c.excerpt.toLowerCase()).join('\n');
    const covered = params.expectedCitations.filter((exp) =>
      citedText.includes(exp.toLowerCase().slice(0, 40)),
    ).length;
    recall = covered / params.expectedCitations.length;
  }

  return { precision, recall };
}

export function computeAbstentionQuality(
  cases: Array<{ shouldAbstain: boolean; abstained: boolean }>,
): {
  abstentionPrecision: number | null;
  abstentionRecall: number | null;
  answerCoverage: number | null;
} {
  const unanswerable = cases.filter((c) => c.shouldAbstain);
  const answerable = cases.filter((c) => !c.shouldAbstain);

  const predictedAbstain = cases.filter((c) => c.abstained);
  const truePositiveAbstain = cases.filter((c) => c.shouldAbstain && c.abstained).length;

  const abstentionPrecision =
    predictedAbstain.length > 0 ? truePositiveAbstain / predictedAbstain.length : null;
  const abstentionRecall =
    unanswerable.length > 0 ? truePositiveAbstain / unanswerable.length : null;
  const answerCoverage =
    answerable.length > 0
      ? answerable.filter((c) => !c.abstained).length / answerable.length
      : null;

  return {
    abstentionPrecision,
    abstentionRecall,
    answerCoverage,
  };
}

export function selectRetrievalIdentifiers(
  retrievedChunks: RetrievedChunkDto[],
  relevantChunkIds: string[],
  relevantDocumentIds: string[],
): { retrievedIds: string[]; relevantIds: string[] } {
  if (relevantChunkIds.length > 0) {
    return {
      retrievedIds: retrievedChunks.map((c) => c.chunkId),
      relevantIds: relevantChunkIds,
    };
  }
  if (relevantDocumentIds.length > 0) {
    const uniqueDocIds: string[] = [];
    for (const chunk of retrievedChunks) {
      if (!uniqueDocIds.includes(chunk.documentId)) {
        uniqueDocIds.push(chunk.documentId);
      }
    }
    return {
      retrievedIds: uniqueDocIds,
      relevantIds: relevantDocumentIds,
    };
  }
  return { retrievedIds: [], relevantIds: [] };
}

export function meanNullable(values: Array<number | null>): number | null {
  const valid = values.filter((v): v is number => v !== null && !Number.isNaN(v));
  if (valid.length === 0) return null;
  return valid.reduce((sum, v) => sum + v, 0) / valid.length;
}
