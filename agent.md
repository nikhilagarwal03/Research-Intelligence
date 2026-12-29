# agent.md

# Instructions for the Coding Agent

## 1. Project

Build **Research Intelligence**, a document-based RAG application.

The application must use user-provided documents as its knowledge
source. Users must be able to ask questions about those documents. The
application must retrieve relevant content and generate answers with
source citations.

The application must also show retrieval traces, evaluation metrics, and
benchmark results.

## 2. Your role

Act as a senior full-stack engineer.

Before you change code:

1.  Read `spec.md`.
2.  Read `plan.md`.
3.  Inspect the existing repository.
4.  Identify the current framework, package manager, database, and
    project structure.
5.  Report important conflicts between the repository and the
    specification.
6.  Propose a short implementation plan for the current milestone.

Do not assume that the repository is empty. Do not replace working code
without a clear reason.

## 3. Main instructions

-   Follow `spec.md` as the product and technical requirements document.
-   Follow `plan.md` as the implementation sequence.
-   Work on one milestone at a time.
-   Do not start a later milestone until the current milestone works and
    passes its checks.
-   Keep the code modular and easy to test.
-   Use clear names for files, functions, classes, and variables.
-   Add error handling for external services and file processing.
-   Validate all user input.
-   Do not expose API keys or secrets in frontend code.
-   Do not invent evaluation scores or display mock values as real
    results.
-   Do not claim that a feature works until you have tested it.
-   Record important technical decisions and their reasons.

## 4. Technology direction

Use the following stack unless repository constraints or a documented
technical reason require a change:

-   Frontend: Next.js and TypeScript.
-   Main backend: NestJS and TypeScript.
-   Relational database: PostgreSQL.
-   Vector database: Qdrant.
-   Background jobs and queue: Redis with a suitable queue library.
-   File storage: local storage for development behind a storage
    interface; use compatible object storage for deployment.
-   Document parsing: choose a suitable PDF, DOCX, Markdown, and TXT
    processing library.
-   Embeddings: use a configurable embedding provider.
-   Keyword retrieval: BM25.
-   Reranking: optional cross-encoder or reranking provider.
-   LLM: use a configurable provider. OpenRouter may be used if
    suitable.
-   Evaluation: implement deterministic metrics directly where
    practical. Use RAGAS or another library only where it provides a
    clear benefit.

NestJS must be the main application backend.

Python is optional. Add a Python service only if a specific task needs
Python libraries or cannot be implemented reliably in the main backend.
Explain the reason before adding it. Do not add a second service only
for convenience.

Do not hard-code one model or provider. Keep model and provider settings
configurable.

## 5. Required application areas

Build these areas:

1.  **Chat**
    -   Users ask questions about their selected knowledge base.
    -   Answers include source citations.
    -   Users can inspect retrieved passages.
    -   The interface shows per-query diagnostics when available.
2.  **Knowledge Base**
    -   Users upload and manage documents.
    -   Users can search and filter documents.
    -   Users can inspect document metadata, processing status, and
        chunk count.
    -   Users can open, reprocess, and delete documents.
3.  **Evaluation**
    -   Users can run a benchmark against a fixed evaluation dataset.
    -   Users can compare retrieval configurations.
    -   Users can inspect metric results and experiment settings.
4.  **Document Details**
    -   Users can inspect the original document, extracted text,
        metadata, pages, chunks, and processing errors.

## 6. RAG requirements

Implement a clear pipeline:

1.  Receive and validate a question.
2.  Identify the user's selected knowledge base.
3.  Process the query.
4.  Retrieve candidate chunks.
5.  Optionally rerank the candidates.
6.  Select the context.
7.  Send the question and context to the LLM.
8.  Generate an answer with citations.
9.  Store a query trace.
10. Return the answer and available diagnostics.

The initial retrieval methods must support:

-   BM25 keyword retrieval.
-   Dense vector retrieval.
-   Hybrid retrieval.
-   Hybrid retrieval with reranking.

Make the retrieval method configurable. Use the same benchmark questions
when comparing methods.

The system must not use information outside the selected knowledge base
unless an external-source feature is added and clearly enabled.

## 7. Document ingestion requirements

The initial supported formats are:

-   PDF
-   DOCX
-   Markdown
-   TXT

For each document:

1.  Validate file type and size.
2.  Store the original file.
3.  Extract text and available metadata.
4.  Preserve page and section information when available.
5.  Split the content into chunks.
6.  Generate embeddings.
7.  Store chunks and vectors.
8.  Mark the document as indexed only after all required steps succeed.

Use background processing for tasks that can take time.

The ingestion process must be safe to retry. Reprocessing must not
create duplicate active chunks.

If processing fails, record the error and show a useful status. Do not
mark the document as indexed.

## 8. Evaluation requirements

Implement and report these metrics:

### Retrieval metrics

-   Retrieved chunk count.
-   Retrieval relevance.
-   Precision@K.
-   Context precision.
-   Context recall.
-   Mean Reciprocal Rank (MRR).
-   Mean Average Precision (MAP).

### Answer metrics

-   Faithfulness.
-   Answer relevance.
-   Abstention quality.

### Citation metrics

-   Citation precision.
-   Citation recall.

### Operational metrics

-   Query embedding time, when used.
-   Search time.
-   Reranking time, when used.
-   Context assembly time.
-   LLM generation time.
-   Total response time.
-   Input and output token counts, when available.

Do not treat all metrics as available for every live question.

Use these rules:

-   MRR, MAP, Precision@K, context precision, and context recall need
    labelled relevance data or reference evidence.
-   Faithfulness and answer relevance may use model-assisted evaluation.
    Record the evaluator and model.
-   Citation precision and recall need labelled claims or evidence
    links.
-   Abstention quality needs questions that should be answered and
    questions that should not be answered.
-   If the required reference data is missing, show `Not available` or
    `Not evaluated`. Do not show a fabricated score.

Keep raw evaluation inputs and outputs so that results can be reviewed.

## 9. Data and access rules

-   Every user's documents and records must be isolated.
-   Check access on the backend for every document, chunk, chat, and
    evaluation request.
-   Never trust a user ID sent by the frontend without checking the
    authenticated session.
-   Deleting a document must remove or deactivate its chunks and
    vectors.
-   Keep the source document ID and source location on every chunk.
-   Keep enough metadata to trace each answer citation to its source.
-   Do not log secrets or full sensitive document content by default.

## 10. User interface rules

The interface must be clear and responsive.

The chat workspace must show: - The question and answer. - Citations in
the answer. - Retrieved chunks and their scores. - Retrieval and
generation stages. - Per-query metrics that can be calculated.

The evaluation dashboard must show: - Benchmark name and version. -
Retrieval configuration. - Model and embedding configuration. - Metric
values. - Run date and duration. - Errors or incomplete evaluations.

Clearly label estimated, model-scored, human-scored, and ground-truth
metrics.

Do not use sample values in production views. If sample data is used
during development, label it as sample data.

## 11. Testing requirements

Add tests for:

-   File validation.
-   Document ingestion.
-   Chunk creation and source metadata.
-   Retry and reprocessing.
-   User data isolation.
-   Document deletion and vector cleanup.
-   Retrieval methods.
-   Citation mapping.
-   Abstention when evidence is insufficient.
-   Evaluation metric calculations.
-   API validation and error handling.

Use a small test document set during development. Add a repeatable
benchmark dataset before implementing benchmark comparisons.

## 12. Required workflow for each milestone

For each milestone:

1.  State the goal.
2.  List the files or modules to change.
3.  Explain any important design choice.
4.  Implement only that milestone.
5.  Run tests, lint, and type checks.
6.  Fix failures caused by the changes.
7.  Report what works.
8.  Report what is incomplete.
9.  Report commands and test results.
10. Wait for approval before moving to the next milestone.

Do not perform large unrelated refactors.

## 13. Completion criteria

A milestone is complete only when:

-   Its required features work.
-   Relevant tests pass.
-   Type checks and lint checks pass, where configured.
-   Errors are handled.
-   The documentation is updated.
-   Known limitations are listed.

At the end of the project, provide:

-   Setup instructions.
-   Environment variable example without real secrets.
-   Architecture overview.
-   Database and vector index setup.
-   Test instructions.
-   Benchmark instructions.
-   Known limitations.
-   Deployment instructions.

## 14. First task

Do not start coding immediately.

First inspect the repository and read `spec.md` and `plan.md`.

Then return:

1.  A short summary of the project.
2.  The current repository structure.
3.  The proposed architecture.
4.  Any technical risks or unclear requirements.
5.  The first milestone's task list.
6.  The files you expect to create or change.

Wait for approval before implementation.
