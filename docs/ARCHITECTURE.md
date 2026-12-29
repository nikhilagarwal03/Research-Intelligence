# Architecture Overview

## System Components

1. **Frontend (`apps/web` — Next.js + TypeScript)**
   - App Router UI with authenticated shell (`AppShell`).
   - Screens: `/login`, `/register`, `/knowledge-base`, `/documents/[id]`, `/chat`, `/traces/[id]`, `/evaluation`, `/evaluation/runs/[id]`.
2. **Main Backend (`apps/api` — NestJS + TypeScript)**
   - **Auth & Users**: JWT authentication, `bcryptjs` password hashing, automatic default knowledge base provisioning, strict `userId` ownership checks.
   - **Storage & Documents**: `StorageProvider` interface (`LocalStorageProvider` for dev), magic-byte/extension/size validation (`PDF`, `DOCX`, `Markdown`, `TXT`), paginated search/filter listing, authorized download & deletion.
   - **Ingestion (`BullMQ` + `Redis`)**: Async parsing, overlapping chunking with page/section/offset metadata, batch embedding, Qdrant indexing, and versioned atomic activation to prevent duplicate active chunks.
   - **Retrieval**: Independently selectable `bm25`, `dense`, `hybrid` (Reciprocal Rank Fusion), and `hybrid_rerank` (`RerankerProvider`).
   - **Chat & Traces**: Grounded RAG prompt (`rag-v1`), inline `[C1]` citation mapping, insufficient-evidence abstention, and full `QueryTrace` persistence.
   - **Evaluation**: Versioned datasets, deterministic metrics (`Precision@K`, `Context Precision`, `Context Recall`, `MRR`, `MAP`, `Citation Precision/Recall`, `Abstention Quality`), model-assisted evaluators (`Faithfulness`, `Answer Relevance`), and same-version run comparison.
3. **Shared Types (`packages/shared`)**
   - Shared TypeScript interfaces and enums consumed by both `apps/api` and `apps/web`.

## Database & Vector Index Setup

- **PostgreSQL (Prisma)**: Schema defined in `apps/api/prisma/schema.prisma`. Apply migrations with:
  - Development: `npm run prisma:migrate --workspace=apps/api`
  - Production: `npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma`
- **Qdrant**: `QdrantVectorService` automatically creates `research_chunks_<dimensions>` collections (cosine distance) and payload keyword/bool indexes (`userId`, `knowledgeBaseId`, `documentId`, `isActive`) on first upsert.
