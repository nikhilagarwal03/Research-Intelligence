# Research Intelligence

> **Your private, cite-everything RAG workbench for research papers and technical docs.**
> Built for indie researchers and builders who want **transparent retrieval**, **real metrics**, and **zero black-box magic**.

---

## Why Research Intelligence?

Most RAG demos stop at *"here's a chat box."* Research Intelligence shows you **how every answer was built**:

- **Grounded Answers + Inline Citations** — Every claim links to `[C1]`, `[C2]` source passages with document title, page number, and section.
- **Honest Abstention** — When your knowledge base doesn't have the answer, it says so instead of hallucinating.
- **4 Swappable Retrieval Modes** — Compare **BM25**, **Dense (Qdrant)**, **Hybrid (RRF)**, and **Hybrid + Reranking** side by side.
- **Live Query Diagnostics** — Inspect retrieved chunks, search scores, stage-by-stage latencies, and token usage on every query (`QueryTrace`).
- **Repeatable Benchmarks** — Run versioned evaluation datasets across retrieval configs with deterministic metrics (`Precision@K`, `MRR`, `MAP`, `Context Recall`, `Citation Precision/Recall`, `Abstention Quality`) and optional LLM-judged `Faithfulness` & `Answer Relevance`. Missing labels always show `Not available` or `Not evaluated`—never fake numbers.
- **Strict User Isolation** — Every user gets a private knowledge base enforced at the API, database, and vector-filter layers.

---

## Architecture at a Glance

```text
  Next.js (apps/web) ──► NestJS API (apps/api) ──► PostgreSQL (Prisma)
                              │         │
                              │         ├──► Qdrant (Dense Vectors)
                              │         ├──► Redis + BullMQ (Async Ingestion)
                              │         └──► OpenRouter / OpenAI / Ollama
                              ▼
                     Local Storage (S3-ready interface)
```

- **Frontend**: Next.js (App Router), TypeScript, Tailwind CSS
- **Backend**: NestJS, TypeScript, Prisma ORM, BullMQ
- **Storage**: PostgreSQL (`5433` in dev), Qdrant (`6333`), Redis (`6379`)
- **Supported Formats**: `PDF` (digital text), `DOCX`, `Markdown`, `TXT`

---

## Quick Start (Fastest — Docker + GHCR)

No Node.js setup required. Just **Docker** and **one API key** (`OPENROUTER_API_KEY`).

1. **Create `.env` from `.env.example`**:
   ```bash
   cp .env.example .env
   ```
   Open `.env` and set:
   ```env
   OPENROUTER_API_KEY=sk-or-v1-your-key-here
   JWT_SECRET=any-random-secret-at-least-16-chars
   ```
   *(Prefer free local embeddings? Set `EMBEDDING_PROVIDER=ollama` and `EMBEDDING_MODEL=nomic-embed-text`.)*

2. **Start the entire stack**:
   ```bash
   docker compose -f docker-compose.ghcr.yml up -d
   ```
   *(Or build from source locally with `docker compose -f docker-compose.prod.yml up -d --build`.)*

3. **Open the app**:
   - **Web UI**: `http://localhost:3000` (click **Create one** to register and auto-create your private Knowledge Base)
   - **API Health**: `http://localhost:4000/api/health`

---

## Local Development Setup

For hacking on the code with hot reload (**Node.js 22+**, **npm 11+**, **Docker**):

```bash
# 1. Configure environment
cp .env.example .env   # add OPENROUTER_API_KEY and JWT_SECRET

# 2. Start Postgres, Redis, and Qdrant
docker compose up -d

# 3. Install deps, build shared types, and migrate DB
npm install
npm run build --workspace=packages/shared
npm run prisma:generate --workspace=apps/api
npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma

# 4. Run backend and frontend in separate terminals
npm run dev:api        # http://localhost:4000/api
npm run dev:web        # http://localhost:3000
```

---

## Environment Variables

| Variable | Purpose | Default / Notes |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | Powers embeddings, chat LLM, and reranking | Required (unless using OpenAI/Ollama) |
| `JWT_SECRET` | Signs auth tokens | Required (`16+` chars) |
| `EMBEDDING_PROVIDER` | `openrouter`, `openai`, or `ollama` | `openrouter` |
| `EMBEDDING_MODEL` | Embedding model name | `openai/text-embedding-3-small` |
| `LLM_PROVIDER` | `openrouter` or `openai` | `openrouter` |
| `LLM_MODEL` | Chat completion model | `openai/gpt-4o-mini` |
| `RERANKER_PROVIDER` | `llm` (uses `LLM_PROVIDER`) or `http` | `llm` |
| `DATABASE_URL` | PostgreSQL connection string | `localhost:5433` in dev, `postgres:5432` in Docker |
| `MAX_UPLOAD_SIZE_MB` | Max upload size per document | `25` |

See [.env.example](.env.example) for the full list.

---

## Running Tests

```bash
npm run typecheck   # TypeScript checks across shared, api, web
npm run lint        # ESLint across api and web
npm run test:api    # Jest unit tests (15 suites, 40 tests)
npm run test:e2e    # Supertest E2E suites (4 suites, 6 tests)
npm run build       # Full production build
```

---

## Benchmark Snapshot (4-Paper Corpus)

Evaluated on **56 pages (290 chunks)** across *Attention Is All You Need*, *BERT*, *RAG*, and *DPR* (`12` cases covering factual, multi-doc, table, similar-terminology, ambiguous, and unanswerable queries; `topK = 5`):

| Method | MRR | Answer Coverage | Citation Precision | Citation Recall | Abstention Precision | Faithfulness | Avg Latency |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **BM25** | `1.000` | `0.800` | `0.800` | `0.700` | `0.500` | `1.000` | `2,182 ms` |
| **Dense** | `1.000` | `0.800` | `0.800` | `0.700` | `0.500` | `0.909` | `2,990 ms` |
| **Hybrid (RRF)** | `1.000` | `0.900` | `0.900` | `0.800` | `0.667` | `0.909` | `3,183 ms` |
| **Hybrid + Rerank** | `1.000` | **`1.000`** | **`1.000`** | **`0.850`** | **`1.000`** | **`1.000`** | `7,747 ms` |

See [Benchmark Results](docs/BENCHMARK_RESULTS.md) for the full operational breakdown.

---

## Docs

- [Architecture & Vector Index Setup](docs/ARCHITECTURE.md)
- [Benchmark & Evaluation Guide](docs/BENCHMARKS.md)
- [Benchmark Results (4-Paper Corpus)](docs/BENCHMARK_RESULTS.md)
- [Backup & Recovery Guide](docs/BACKUP_AND_RECOVERY.md)

---

## Known Limitations

- **Scanned PDFs / OCR**: Scanned image-only PDFs fail with a clear error until an OCR pipeline is added.
- **Complex PDF Tables**: Standard text extraction (`pdf-parse`) may flatten multi-column layouts or complex tables.
- **Private KBs Only**: Shared/collaborative knowledge bases are deferred to a future release.
- **Local File Storage**: Uses `LocalStorageProvider` by default; multi-instance cloud deployments should implement an S3/R2 `StorageProvider`.
