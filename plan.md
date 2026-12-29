# plan.md

# Development Plan

## 1. Purpose

This file defines the order of development for Research Intelligence.

Build the application in small, testable milestones.

Do not build all features at once. Complete and test each milestone
before moving to the next one.

Read `spec.md` for the full product and technical requirements. Read
`agent.md` for coding rules.

## 2. Development principles

-   Build a working product before adding advanced features.
-   Keep NestJS as the main backend.
-   Add Python only when a clear technical need exists.
-   Keep retrieval methods replaceable.
-   Keep embedding and LLM providers configurable.
-   Store source information with every chunk.
-   Make evaluation results repeatable.
-   Do not display fake metrics.
-   Add tests as each feature is built.
-   Keep the user interface simple and consistent.

## 3. Milestone 0 --- Repository review and technical design

### Tasks

1.  Inspect the repository.
2.  Read `agent.md` and `spec.md`.
3.  Identify the package manager and existing code.
4.  Confirm the frontend and backend structure.
5.  Confirm the local development requirements.
6.  Propose the database schema.
7.  Propose the document storage design.
8.  Propose the vector collection design.
9.  Propose the background job design.
10. Identify technical risks.

### Deliverables

-   Repository review.
-   Architecture diagram.
-   Proposed folder structure.
-   Initial database schema.
-   Environment variable list.
-   Development setup instructions.
-   Milestone 1 task list.

### Completion checks

-   The architecture supports the requirements in `spec.md`.
-   NestJS is the main backend.
-   Any proposed Python service has a clear reason.
-   The developer has approved the design.

Do not implement application features in this milestone.

## 4. Milestone 1 --- Application foundation

### Tasks

1.  Set up the Next.js application.
2.  Set up the NestJS application.
3.  Configure TypeScript and linting.
4.  Configure environment variables.
5.  Connect PostgreSQL.
6.  Configure database migrations.
7.  Add basic health-check endpoints.
8.  Add a consistent application layout and navigation.
9.  Add authentication and user ownership.
10. Add backend authorization checks.

### Deliverables

-   Frontend runs locally.
-   Backend runs locally.
-   Database connection works.
-   Migrations work.
-   User authentication works.
-   Health checks work.
-   Basic navigation is available.

### Completion checks

-   Frontend and backend start with documented commands.
-   Database migrations run successfully.
-   Protected routes reject unauthenticated requests.
-   Tests cover authentication and basic access control.

## 5. Milestone 2 --- Knowledge base and document management

### Tasks

1.  Create the Knowledge Base data model.
2.  Create the Document data model.
3.  Add document upload.
4.  Validate file type and size.
5.  Store original files.
6.  Add document listing.
7.  Add search and filters.
8.  Add document status.
9.  Add document details.
10. Add delete action.
11. Add pagination.

### Initial formats

-   PDF
-   DOCX
-   Markdown
-   TXT

### Deliverables

-   Knowledge Base screen.
-   Upload workflow.
-   Document list.
-   Document details screen.
-   Document status display.

### Completion checks

-   A user can upload and view a document.
-   A user can only view their own documents.
-   Invalid files are rejected.
-   File storage errors are handled.
-   Delete actions are authorized.

## 6. Milestone 3 --- Document processing and indexing

### Tasks

1.  Add a background job queue.
2.  Create a document processing job.
3.  Extract text from supported files.
4.  Extract metadata where available.
5.  Preserve page and section information where possible.
6.  Handle tables where the parser supports them.
7.  Clean extracted text.
8.  Implement the initial chunking strategy.
9.  Store chunks in PostgreSQL.
10. Generate embeddings.
11. Store vectors in Qdrant.
12. Update document processing status.
13. Add retry and failure handling.
14. Add safe reprocessing.

### Deliverables

-   Document processing pipeline.
-   Chunk storage.
-   Vector indexing.
-   Processing status and error display.
-   Chunk inspection in document details.

### Completion checks

-   A supported document can be processed.
-   Chunks link to their source document.
-   Page or section metadata is preserved when available.
-   Failed jobs show a useful error.
-   Retrying a job does not create duplicate active chunks.
-   Deleting a document also removes its vectors.

## 7. Milestone 4 --- Basic RAG chat

### Tasks

1.  Add a chat and conversation data model.
2.  Add a question input.
3.  Implement dense vector retrieval.
4.  Select the top retrieved chunks.
5.  Build the LLM context.
6.  Add the answer-generation prompt.
7.  Generate an answer from the selected context.
8.  Add source citations.
9.  Add source passage inspection.
10. Add insufficient-evidence handling.
11. Store the query trace.

### Deliverables

-   Chat screen.
-   Conversation history.
-   Answers grounded in retrieved context.
-   Source citations.
-   Retrieved chunk display.
-   Basic query trace.

### Completion checks

-   A user can ask a question about indexed documents.
-   The answer uses the selected knowledge base.
-   Citations link to the correct document and source location when
    available.
-   The system can state when evidence is insufficient.
-   Query traces are stored and access-controlled.

## 8. Milestone 5 --- Live diagnostics

### Tasks

1.  Record retrieval settings.
2.  Record retrieved chunks and scores.
3.  Record selected context chunks.
4.  Record reranking results when available.
5.  Record model and prompt settings.
6.  Measure pipeline stage times.
7.  Record token usage when the provider returns it.
8.  Build the diagnostics panel.
9.  Clearly label metrics that are not available for a live query.

### Diagnostics to show

-   Retrieved chunk count.
-   Per-chunk retrieval scores.
-   Retrieval method.
-   Selected context chunks.
-   Search time.
-   Context assembly time.
-   Generation time.
-   Total response time.
-   Token usage, when available.

### Deliverables

-   Per-query diagnostics panel.
-   Query trace detail view.
-   Stage timing display.

### Completion checks

-   The panel shows data from the actual query trace.
-   The panel does not use placeholder values.
-   Missing metrics show `Not available` or `Not evaluated`.
-   The user can inspect retrieved evidence.

## 9. Milestone 6 --- Retrieval methods

### Tasks

1.  Add BM25 retrieval.
2.  Add dense vector retrieval as a separate method.
3.  Add hybrid retrieval.
4.  Add configurable top-K values.
5.  Add optional reranking.
6.  Record each retrieval configuration.
7.  Add tests for ranking and filtering.
8.  Allow a query or benchmark run to select a retrieval configuration.

### Configurations to compare

-   BM25.
-   Dense vector retrieval.
-   Hybrid retrieval.
-   Hybrid retrieval with reranking.

### Deliverables

-   Configurable retrieval service.
-   Retrieval method selection.
-   Retrieval trace for each method.

### Completion checks

-   Each method can run independently.
-   Each method returns source-linked chunks.
-   The same query can be run with different configurations.
-   Retrieval settings are saved with the trace.

## 10. Milestone 7 --- Evaluation dataset and metrics

### Tasks

1.  Define a versioned benchmark dataset format.
2.  Add test questions.
3.  Add expected answers.
4.  Add relevant document and chunk labels.
5.  Add expected citation evidence.
6.  Add answerable and unanswerable labels.
7.  Implement deterministic ranking metrics.
8.  Add context precision and recall evaluation.
9.  Add faithfulness evaluation.
10. Add answer relevance evaluation.
11. Add citation precision and recall evaluation.
12. Add abstention evaluation.
13. Store raw results and evaluator details.

### Metrics

**Retrieval** - Retrieved chunks. - Retrieval relevance. -
Precision@K. - Context precision. - Context recall. - MRR. - MAP.

**Answer** - Faithfulness. - Answer relevance. - Abstention quality.

**Citation** - Citation precision. - Citation recall.

**Operational** - Stage latency. - Total latency. - Token usage.

### Completion checks

-   Metric calculations have unit tests.
-   Metrics use the correct reference data.
-   Evaluator models and prompt versions are recorded.
-   Missing reference data does not produce a score.
-   Benchmark runs can be repeated.

## 11. Milestone 8 --- Evaluation dashboard and experiment comparison

### Tasks

1.  Build the evaluation dashboard.
2.  Add benchmark run history.
3.  Show dataset name and version.
4.  Show retrieval configuration.
5.  Show model and embedding configuration.
6.  Show metric results.
7.  Compare retrieval methods.
8.  Show latency and token usage.
9.  Show errors and skipped test cases.
10. Allow users to open a run and inspect individual cases.

### Deliverables

-   Evaluation dashboard.
-   Benchmark run details.
-   Configuration comparison.
-   Per-question evaluation results.

### Completion checks

-   Comparisons use the same dataset version.
-   Every result links to its configuration.
-   Users can inspect individual test cases.
-   The dashboard does not combine unrelated metrics into one
    unexplained score.

## 12. Milestone 9 --- Reliability and security review

### Tasks

1.  Test user data isolation.
2.  Test document deletion.
3.  Test vector cleanup.
4.  Test job retries.
5.  Test duplicate upload and reprocessing behaviour.
6.  Test malformed files.
7.  Test provider timeouts.
8.  Test insufficient-evidence questions.
9.  Review secret handling.
10. Review logs and error messages.
11. Add rate limits where required.
12. Document backup and recovery needs.

### Completion checks

-   Users cannot access other users' data.
-   Failed jobs do not create false indexed states.
-   Document deletion removes related data.
-   Provider failures return useful errors.
-   Secrets are not exposed to the frontend.

## 13. Milestone 10 --- Deployment and documentation

### Tasks

1.  Prepare production environment variables.
2.  Configure PostgreSQL.
3.  Configure Qdrant.
4.  Configure Redis.
5.  Configure object storage.
6.  Deploy the frontend.
7.  Deploy the NestJS backend.
8.  Deploy background workers.
9.  Configure logs and health checks.
10. Test the full application in production.
11. Write setup and deployment documentation.
12. Document known limitations.

### Deliverables

-   Deployed application.
-   Setup guide.
-   Environment variable example.
-   Architecture documentation.
-   Database setup instructions.
-   Benchmark instructions.
-   Known limitations.

### Completion checks

-   A new developer can run the project by following the setup guide.
-   The deployed application can upload, index, retrieve, and answer
    questions.
-   Evaluation runs work in the deployed environment.
-   Health checks and error logs are available.

## 14. Later improvements

Do not start these until the core milestones are complete:

-   Better table extraction.
-   OCR for scanned PDFs.
-   Structure-aware and semantic chunking.
-   Query rewriting.
-   Multi-query retrieval.
-   Advanced reranking.
-   Multi-document comparison.
-   Literature review generation.
-   Research methodology extraction.
-   Research-gap exploration.
-   Web page ingestion.
-   Shared knowledge bases.

## 15. Required milestone report

At the end of every milestone, report:

1.  What was implemented.
2.  Which files changed.
3.  Which tests were run.
4.  Test results.
5.  What remains incomplete.
6.  Known issues.
7.  Any changes to the architecture.
8.  The next milestone proposal.

Wait for approval before starting the next milestone.
