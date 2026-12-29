import { Injectable } from '@nestjs/common';
import { RetrievedChunkDto } from '@research-intelligence/shared';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class Bm25RetrieverService {
  constructor(private readonly prisma: PrismaService) {}

  tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((token) => token.length > 1);
  }

  scoreDocuments(
    query: string,
    docs: Array<{ id: string; text: string }>,
    k1 = 1.5,
    b = 0.75,
  ): Map<string, number> {
    const queryTerms = Array.from(new Set(this.tokenize(query)));
    const scores = new Map<string, number>();

    if (queryTerms.length === 0 || docs.length === 0) {
      return scores;
    }

    const tokenizedDocs = docs.map((d) => ({
      id: d.id,
      tokens: this.tokenize(d.text),
    }));

    const totalLength = tokenizedDocs.reduce((sum, d) => sum + d.tokens.length, 0);
    const avgDocLength = totalLength / tokenizedDocs.length || 1;
    const numDocs = tokenizedDocs.length;

    const docFreq = new Map<string, number>();
    for (const term of queryTerms) {
      let count = 0;
      for (const doc of tokenizedDocs) {
        if (doc.tokens.includes(term)) {
          count += 1;
        }
      }
      docFreq.set(term, count);
    }

    for (const doc of tokenizedDocs) {
      const termCounts = new Map<string, number>();
      for (const token of doc.tokens) {
        termCounts.set(token, (termCounts.get(token) ?? 0) + 1);
      }

      let score = 0;
      const docLen = doc.tokens.length || 1;

      for (const term of queryTerms) {
        const tf = termCounts.get(term) ?? 0;
        if (tf === 0) continue;

        const df = docFreq.get(term) ?? 0;
        const idf = Math.log(1 + (numDocs - df + 0.5) / (df + 0.5));
        const numerator = tf * (k1 + 1);
        const denominator = tf + k1 * (1 - b + (b * docLen) / avgDocLength);
        score += idf * (numerator / denominator);
      }

      if (score > 0) {
        scores.set(doc.id, score);
      }
    }

    return scores;
  }

  async search(params: {
    userId: string;
    knowledgeBaseId: string;
    query: string;
    limit: number;
  }): Promise<RetrievedChunkDto[]> {
    const chunks = await this.prisma.chunk.findMany({
      where: {
        userId: params.userId,
        knowledgeBaseId: params.knowledgeBaseId,
        isActive: true,
      },
      include: {
        document: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });

    if (chunks.length === 0) {
      return [];
    }

    const scoreMap = this.scoreDocuments(
      params.query,
      chunks.map((c) => ({ id: c.id, text: c.text })),
    );

    const ranked = chunks
      .map((chunk) => ({
        chunk,
        score: scoreMap.get(chunk.id) ?? 0,
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, params.limit);

    return ranked.map(({ chunk, score }) => ({
      chunkId: chunk.id,
      documentId: chunk.documentId,
      documentTitle: chunk.document.title,
      chunkOrder: chunk.chunkOrder,
      text: chunk.text,
      pageNumber: chunk.pageNumber,
      sectionTitle: chunk.sectionTitle,
      score,
      scoreType: 'bm25',
    }));
  }
}
