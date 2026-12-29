# spec.md

# Product and Technical Specification

## 1. Product name

**Research Intelligence**

## 2. Product summary

Research Intelligence is a document-based RAG application.

Users upload research papers and other documents. The application
processes these files and stores their content in a searchable knowledge
base.

Users can ask questions about the knowledge base. The application
retrieves relevant passages and uses them to generate answers.

Each answer must include source citations where evidence is available.

The application also shows retrieval traces, evaluation metrics, and
benchmark results. Users can compare different retrieval methods.

## 3. Product goals

The application must:

1.  Create a searchable knowledge base from user documents.
2.  Answer questions using the selected knowledge base.
3.  Show the source passages used for each answer.
4.  Show how the retrieval pipeline processed each question.
5.  Measure retrieval quality and answer quality.
6.  Compare retrieval configurations with a repeatable benchmark.
7.  Let users view and manage all documents in their knowledge base.

## 4. Users and access model

The initial design must support multiple users.

Each user has a private knowledge base. A user must not access another
user's documents, chunks, conversations, or evaluation runs.

The data model should allow shared knowledge bases in a later version.
Do not build shared access unless it is included in an approved
milestone.

Authentication is required before private document operations are
available.

## 5. Supported files

Initial formats:

-   PDF
-   DOCX
-   Markdown
-   TXT

Do not include web page crawling or URL ingestion in the first version.

The application must validate file type and size. The maximum file size
must be configurable.

Scanned PDFs may need OCR. Treat OCR as a separate capability. If OCR is
not available, show a clear processing status or error.

## 6. Main screens

### 6.1 Chat and diagnostics

This is the main workspace.

The screen must contain:

**Chat area** - Question input. - Conversation history. - Generated
answer. - Source citations. - Links to source documents. - Supporting
passages. - Clear indication when the knowledge base does not contain
enough evidence.

**Diagnostics area** - Retrieved chunk count. - Retrieved chunks and
their relevance scores. - Retrieval method. - Reranking results, when
used. - Final context sent to the LLM. - Pipeline stage timings. - Token
usage, when available. - Metrics that can be calculated for the current
query.

The user must be able to inspect a citation and open the source document
at the correct page or section when the parser provides that
information.

### 6.2 Knowledge base

Show all documents that belong to the current user's knowledge base.

Each document row must show:

-   Document title or file name.
-   Author, when available.
-   File type.
-   Page count, when available.
-   Upload date.
-   Processing status.
-   Number of indexed chunks.
-   Available actions.

Required actions:

-   Upload.
-   Search.
-   Filter.
-   Open details.
-   Reprocess.
-   Delete.

### 6.3 Document details

Show:

-   Original file.
-   Extracted metadata.
-   Extracted text.
-   Page or section information.
-   Chunk list.
-   Chunk boundaries.
-   Indexing status.
-   Processing errors.
-   Reprocess action.

Each chunk must link to its source document and source location when
available.

### 6.4 Evaluation dashboard

Show benchmark results and experiment comparisons.

Each evaluation run must record:

-   Dataset name and version.
-   Dataset size.
-   Retrieval method.
-   Chunking configuration.
-   Embedding model and version.
-   Reranker and version, when used.
-   LLM and version.
-   Prompt or pipeline version.
-   Metric results.
-   Run date.
-   Duration.
-   Errors and skipped cases.

Users must be able to compare runs that use the same dataset version.

## 7. Document ingestion

The ingestion pipeline must perform these steps:

1.  Receive the file.
2.  Validate the file.
3.  Store the original file.
4.  Extract text.
5.  Extract metadata where available.
6.  Preserve page, section, and table information where possible.
7.  Clean the extracted content without removing important meaning.
8.  Split the content into chunks.
9.  Generate embeddings.
10. Store chunk text and metadata.
11. Store vectors in the vector database.
12. Mark the document as indexed.

Use a background job for long-running processing.

Document status values should include:

-   Uploaded
-   Queued
-   Processing
-   Indexed
-   Failed
-   Deleting

A document is `Indexed` only after all required indexing steps succeed.

The system must support safe retries. A retry must not create duplicate
active chunks.

## 8. Chunk data requirements

Each chunk must store or reference:

-   Chunk ID.
-   User or knowledge base ID.
-   Document ID.
-   Chunk text.
-   Chunk order.
-   Page number, when available.
-   Section title, when available.
-   Character or token offsets, when available.
-   Embedding model and version.
-   Creation and indexing status.

Keep source metadata with the chunk. Do not store vectors without a
reliable link to the original document.

Chunking methods must be configurable in later milestones. The initial
method may use a simple, documented strategy.

## 9. RAG query pipeline

The query pipeline must:

1.  Receive the question.
2.  Check the user's access to the selected knowledge base.
3.  Apply query processing when configured.
4.  Retrieve candidate chunks.
5.  Optionally rerank the candidates.
6.  Select the context for generation.
7.  Send the question and context to the LLM.
8.  Generate an answer.
9.  Attach source citations.
10. Record a query trace.
11. Return the answer and available diagnostics.

The LLM must be instructed to use the supplied context. It must state
when the available evidence does not support an answer.

The application must not use outside knowledge as evidence unless an
external-source feature is added and clearly enabled.

## 10. Retrieval methods

The system must support these methods as separate configurations:

1.  **BM25:** Keyword-based retrieval.
2.  **Dense retrieval:** Embedding-based vector search.
3.  **Hybrid retrieval:** A combination of keyword and vector results.
4.  **Hybrid retrieval with reranking:** Rerank the candidate results
    before context assembly.

Record the configuration used for each query and evaluation run.

The system must use the same benchmark dataset when it compares
retrieval methods.

## 11. Metrics and definitions

Show metrics in three groups. Do not combine different metric types into
one unexplained score.

### 11.1 Retrieval metrics

**Retrieved chunks** - Count of chunks returned by the retrieval
stage. - Also show the number of chunks selected for the final context.

**Retrieval relevance** - Relevance of retrieved chunks to the
question. - Show per-chunk scores and identify whether each score is a
search score or a relevance evaluation score. - Do not treat a vector
similarity score as a calibrated probability.

**Precision@K** - The fraction of the top K retrieved chunks that are
labelled relevant. - Formula: relevant chunks in top K / K.

**Context precision** - Measures whether relevant retrieved context is
ranked above irrelevant context. - Use a documented implementation and
labelled reference data.

**Context recall** - Measures whether the retrieved context contains the
information needed to answer the question. - Requires reference evidence
or a reference answer.

**MRR --- Mean Reciprocal Rank** - Measures the rank of the first
relevant result across queries. - For each query, reciprocal rank is 1 /
rank of the first relevant result. It is 0 if no relevant result is
found. - MRR is the mean of reciprocal ranks across queries.

**MAP --- Mean Average Precision** - Measures ranking quality across all
relevant results. - Calculate average precision for each query, then
take the mean across queries. - Use labelled relevance data.

### 11.2 Answer metrics

**Faithfulness** - Measures whether the answer's claims are supported by
the retrieved context. - Use model-assisted evaluation or human
review. - Record the evaluator model and prompt version.

**Answer relevance** - Measures whether the answer addresses the user's
question. - Use model-assisted evaluation or human review. - Do not
confuse relevance with factual correctness.

**Abstention quality** - Measures whether the system makes the correct
choice to answer or abstain. - Test both answerable and unanswerable
questions. - Report appropriate measures such as abstention precision,
abstention recall, and answer coverage. - Do not reward the system for
refusing every question.

### 11.3 Citation metrics

**Citation precision** - The fraction of provided citations that support
the claims linked to them.

**Citation recall** - The fraction of claims that need evidence and have
adequate supporting citations.

Citation evaluation requires labelled claims, expected evidence, or
human review. A citation that points to a document is not automatically
a correct citation.

### 11.4 Operational metrics

Record:

-   Query embedding time, when used.
-   Search time.
-   Reranking time, when used.
-   Context assembly time.
-   LLM generation time.
-   Total response time.
-   Input and output tokens, when available.
-   Errors and timeouts.

## 12. Metric availability and display rules

Not every metric can be calculated for every live question.

Use these rules:

-   Show live retrieval counts, search scores, timings, and token usage
    when available.
-   Show benchmark metrics only when the required labels or reference
    data exist.
-   Show model-assisted metrics only when an evaluator has run.
-   Show `Not evaluated` when no evaluation has run.
-   Show `Not available` when required data is missing.
-   Show the evaluation method and evaluator for each score.
-   Never display placeholder values as real results.
-   Do not call a similarity score a relevance probability.
-   Keep raw results so that users can inspect how a score was produced.

## 13. Benchmark dataset

Create a versioned dataset for repeatable evaluation.

Each test case should include, where applicable:

-   Question.
-   Knowledge base or document set.
-   Expected answer.
-   Relevant document IDs.
-   Relevant chunk IDs or evidence passages.
-   Relevance labels for ranked retrieval.
-   Expected citation evidence.
-   Whether the system should answer or abstain.
-   Notes for human reviewers.

Include different question types:

-   Direct factual questions.
-   Questions that need information from more than one document.
-   Questions about methods and results.
-   Questions about tables.
-   Questions with similar terminology.
-   Ambiguous questions.
-   Questions with no answer in the knowledge base.

## 14. Query trace

Store a trace for each query.

The trace should include:

-   Query ID.
-   User and knowledge base IDs.
-   Original question.
-   Processed query, if changed.
-   Retrieval method and settings.
-   Retrieved chunk IDs and scores.
-   Reranked results, when used.
-   Final context chunk IDs.
-   Model and prompt version.
-   Generated answer.
-   Citation links.
-   Stage timings.
-   Token usage, when available.
-   Errors.
-   Evaluation results, when run.

Apply data access rules to traces. Do not expose one user's traces to
another user.

## 15. Data model areas

The database design should cover these entities:

-   User
-   KnowledgeBase
-   Document
-   DocumentProcessingJob
-   Chunk
-   Conversation
-   Message
-   QueryTrace
-   EvaluationDataset
-   EvaluationCase
-   EvaluationRun
-   EvaluationResult
-   RetrievalConfiguration

The final schema may change after the repository and architecture
review. Keep ownership and source relationships clear.

## 16. Non-functional requirements

### Security

-   Enforce user-level access checks on the backend.
-   Validate uploaded files.
-   Store secrets on the server.
-   Use safe file names and storage paths.
-   Do not trust IDs supplied by the frontend without authorization
    checks.

### Reliability

-   Use background jobs for long-running work.
-   Support retries.
-   Prevent duplicate active chunks.
-   Handle provider errors and timeouts.
-   Keep document and vector deletion consistent.

### Performance

-   Paginate document and trace lists.
-   Avoid loading full documents into list views.
-   Record stage timings.
-   Keep retrieval and generation settings configurable.

### Maintainability

-   Use modular backend services.
-   Keep provider integrations behind interfaces.
-   Add tests for core logic.
-   Document setup and configuration.

## 17. Out of scope for the first version

Do not build these features in the first version:

-   Web crawling.
-   Automatic research-gap discovery.
-   Autonomous research agents.
-   Paper recommendations from the public internet.
-   Collaborative editing.
-   Public sharing of knowledge bases.
-   Fine-tuning models.
-   Complex knowledge graphs.

These features may be considered after the core system works.

## 18. Acceptance criteria

The first usable release is complete when:

1.  A user can sign in.
2.  A user can upload a supported document.
3.  The system can process and index the document.
4.  The user can see the document in the knowledge base.
5.  The user can ask a question about the document.
6.  The system retrieves relevant chunks.
7.  The answer includes source citations.
8.  The user can inspect the retrieved chunks.
9.  The system records a query trace.
10. The system displays available live diagnostics.
11. A user cannot access another user's data.
12. Tests cover ingestion, retrieval, citations, and access control.
