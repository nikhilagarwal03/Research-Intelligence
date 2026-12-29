# Backup and Recovery Guide

Research Intelligence stores state across three persistent stores:

1. **PostgreSQL**: Users, knowledge bases, documents, chunks, conversations, query traces, evaluation datasets, and benchmark runs.
2. **Qdrant**: Dense vector embeddings and payload metadata (`research_chunks_<dim>` collections).
3. **File Storage (`STORAGE_LOCAL_PATH` or S3-compatible bucket)**: Original uploaded PDF, DOCX, Markdown, and TXT files.

## Backup Procedures

### 1. PostgreSQL
Create a compressed logical backup:
```bash
pg_dump "$DATABASE_URL" --format=custom --file=backup_$(date +%Y%m%d_%H%M%S).dump
```

### 2. Qdrant
Create a snapshot for each active collection via Qdrant's REST API:
```bash
curl -X POST "$QDRANT_URL/collections/research_chunks_1536/snapshots"
```
Alternatively, since PostgreSQL holds the authoritative `Chunk` text and original files are in `STORAGE_LOCAL_PATH`, vectors can be rebuilt by triggering document reprocessing if needed.

### 3. Original Document Storage
Back up the directory configured by `STORAGE_LOCAL_PATH` (or enable bucket versioning and cross-region replication in object storage).

## Recovery Procedures

1. **Restore PostgreSQL**:
   ```bash
   pg_restore --clean --if-exists --dbname="$DATABASE_URL" backup_file.dump
   ```
2. **Restore Original Files**:
   Restore `STORAGE_LOCAL_PATH` (or object storage bucket) to the exact `storage_key` paths referenced by `documents.storage_key`.
3. **Restore or Rebuild Qdrant Vectors**:
   - Restore Qdrant collection snapshots, **or**
   - Reprocess documents via `POST /api/documents/:id/reprocess` to regenerate embeddings and Qdrant points cleanly without creating duplicate active chunks.
4. **Verify Health**:
   Check `GET /api/health` and confirm `status: "ok"` and `services.database: "up"`.
