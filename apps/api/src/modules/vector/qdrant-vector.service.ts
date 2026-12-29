import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QdrantClient } from '@qdrant/js-client-rest';
import * as crypto from 'crypto';

export interface VectorChunkPoint {
  id: string;
  vector: number[];
  payload: {
    chunkId: string;
    userId: string;
    knowledgeBaseId: string;
    documentId: string;
    documentVersion: number;
    isActive: boolean;
    pageNumber: number | null;
    sectionTitle: string | null;
  };
}

@Injectable()
export class QdrantVectorService {
  private readonly client: QdrantClient;
  private readonly ensuredCollections = new Set<string>();

  constructor(configService: ConfigService) {
    const url = configService.get<string>('QDRANT_URL', 'http://localhost:6333');
    const apiKey = configService.get<string>('QDRANT_API_KEY', '');
    this.client = new QdrantClient({
      url,
      checkCompatibility: false,
      ...(apiKey ? { apiKey } : {}),
    });
  }

  getCollectionName(dimensions: number): string {
    return `research_chunks_${dimensions}`;
  }

  private toQdrantPointId(chunkId: string): string {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(chunkId)) {
      return chunkId;
    }
    const hex = crypto.createHash('sha256').update(chunkId).digest('hex').slice(0, 32);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  }

  async ensureCollection(dimensions: number): Promise<string> {
    const collectionName = this.getCollectionName(dimensions);
    if (this.ensuredCollections.has(collectionName)) {
      return collectionName;
    }

    try {
      const existing = await this.client.getCollections();
      const found = existing.collections.some((c) => c.name === collectionName);

      if (!found) {
        await this.client.createCollection(collectionName, {
          vectors: {
            size: dimensions,
            distance: 'Cosine',
          },
        });

        await Promise.all([
          this.client.createPayloadIndex(collectionName, {
            field_name: 'userId',
            field_schema: 'keyword',
          }),
          this.client.createPayloadIndex(collectionName, {
            field_name: 'knowledgeBaseId',
            field_schema: 'keyword',
          }),
          this.client.createPayloadIndex(collectionName, {
            field_name: 'documentId',
            field_schema: 'keyword',
          }),
          this.client.createPayloadIndex(collectionName, {
            field_name: 'isActive',
            field_schema: 'bool',
          }),
        ]);
      }

      this.ensuredCollections.add(collectionName);
      return collectionName;
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to initialize Qdrant collection: ${(error as Error).message}`,
      );
    }
  }

  async upsertChunks(dimensions: number, points: VectorChunkPoint[]): Promise<void> {
    if (points.length === 0) return;

    const collectionName = await this.ensureCollection(dimensions);
    try {
      await this.client.upsert(collectionName, {
        wait: true,
        points: points.map((p) => ({
          id: this.toQdrantPointId(p.id),
          vector: p.vector,
          payload: p.payload,
        })),
      });
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to upsert vectors to Qdrant: ${(error as Error).message}`,
      );
    }
  }

  async deleteByDocumentId(documentId: string, documentVersion?: number): Promise<void> {
    try {
      const collections = await this.client.getCollections();
      const targetCollections = collections.collections
        .map((c) => c.name)
        .filter((name) => name.startsWith('research_chunks_'));

      const must: Array<Record<string, unknown>> = [
        { key: 'documentId', match: { value: documentId } },
      ];
      if (documentVersion !== undefined) {
        must.push({ key: 'documentVersion', match: { value: documentVersion } });
      }

      for (const collectionName of targetCollections) {
        await this.client.delete(collectionName, {
          wait: true,
          filter: { must },
        });
      }
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to delete vectors from Qdrant: ${(error as Error).message}`,
      );
    }
  }

  async searchChunks(params: {
    vector: number[];
    userId: string;
    knowledgeBaseId: string;
    limit: number;
  }): Promise<Array<{ chunkId: string; score: number }>> {
    const collectionName = this.getCollectionName(params.vector.length);

    try {
      const existing = await this.client.getCollections();
      const found = existing.collections.some((c) => c.name === collectionName);
      if (!found) {
        return [];
      }

      const results = await this.client.query(collectionName, {
        query: params.vector,
        limit: params.limit,
        with_payload: true,
        filter: {
          must: [
            { key: 'userId', match: { value: params.userId } },
            { key: 'knowledgeBaseId', match: { value: params.knowledgeBaseId } },
            { key: 'isActive', match: { value: true } },
          ],
        },
      });

      return results.points.map((hit) => ({
        chunkId: String(hit.payload?.chunkId ?? hit.id),
        score: hit.score,
      }));
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to search vectors in Qdrant: ${(error as Error).message}`,
      );
    }
  }
}
