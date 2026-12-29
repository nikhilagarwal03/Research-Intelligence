# Research Intelligence

A multi-user, document-based RAG application with source citations, retrieval traces, live diagnostics, and repeatable benchmark evaluation.

## Prerequisites

- **Node.js** 22+ and **npm** 11+
- **Docker** (for PostgreSQL, Redis, and Qdrant)
- API keys for your configured embedding and LLM providers (e.g., `OPENAI_API_KEY`, `OPENROUTER_API_KEY`)

## Local Development Setup

1. Copy the environment template and fill in your secrets:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL, Redis, and Qdrant:
   ```bash
   docker compose up -d
   ```
3. Install workspace dependencies:
   ```bash
   npm install
   ```
4. Build shared types, generate the Prisma client, and run database migrations:
   ```bash
   npm run build --workspace=packages/shared
   npm run prisma:generate --workspace=apps/api
   npm run prisma:migrate --workspace=apps/api
   ```
5. Start the backend and frontend in separate terminals:
   ```bash
   npm run dev:api
   npm run dev:web
   ```

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:4000/api`
- Health Check: `http://localhost:4000/api/health`

## Testing

Run typechecks, lint, unit tests, e2e tests, and production builds:
```bash
npm run typecheck
npm run lint
npm run test:api
npm run test:e2e
npm run build
```

## Documentation

- [Architecture & Database/Vector Setup](docs/ARCHITECTURE.md)
- [Benchmark & Evaluation Guide](docs/BENCHMARKS.md)
- [Backup & Recovery Guide](docs/BACKUP_AND_RECOVERY.md)

## Production Deployment

### Option A: Pull pre-built images from GitHub Container Registry (Fastest)
1. Create `.env` from `.env.example` with strong `JWT_SECRET`, `POSTGRES_PASSWORD`, and provider API keys.
2. Set `GITHUB_OWNER=<your-lowercase-github-username>` (or update `docker-compose.ghcr.yml`) and start:
   ```bash
   docker compose -f docker-compose.ghcr.yml up -d
   ```

### Option B: Build from source
1. Create a production `.env` from `.env.example` with strong `JWT_SECRET`, `POSTGRES_PASSWORD`, and provider API keys.
2. Build and start all services:
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```
3. Verify `GET /api/health` returns `{"status":"ok","services":{"database":"up"}}`.

## Known Limitations

- **Scanned PDFs / OCR**: Scanned PDFs without an embedded text layer cannot be indexed yet and fail with a clear error message.
- **Complex PDF Tables**: Standard text extraction (`pdf-parse`) may flatten complex multi-column tables.
- **Single-tenant Private KBs**: Knowledge bases are private per user; shared/collaborative knowledge bases are deferred to a later version.
- **Local Storage Default**: Development uses `LocalStorageProvider`; for multi-instance cloud deployments, implement an S3-compatible `StorageProvider`.
