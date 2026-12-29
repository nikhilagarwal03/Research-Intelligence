# Benchmark & Evaluation Guide

## Creating a Benchmark Dataset

Use the **Evaluation** screen (`/evaluation`) or `POST /api/evaluation/datasets` to create a versioned dataset (`name` + `version`).

Each test case supports:
- `question`: The prompt to evaluate.
- `questionType`: `factual`, `multi_doc`, `methods_results`, `tables`, `similar_terminology`, `ambiguous`, or `unanswerable`.
- `expectedAnswer`: Reference answer (optional).
- `relevantDocumentIds` / `relevantChunkIds`: Ground-truth IDs used for `Precision@K`, `Context Precision`, `Context Recall`, `MRR`, `MAP`, and `Citation Precision/Recall`.
- `shouldAbstain`: `true` for unanswerable questions, `false` for answerable questions.

## Running & Comparing Configurations

1. Select a dataset and run it with each retrieval configuration (`bm25`, `dense`, `hybrid`, `hybrid_rerank`) using the same `topK`.
2. Toggle **Run model-assisted evaluators** if you want LLM-judged `Faithfulness` and `Answer Relevance` (recorded with evaluator model and `eval-v1` prompt version).
3. Select two or more runs from the **same dataset name and version** and click **Compare Selected** to view side-by-side metrics.
4. Any metric lacking required reference labels or not executed displays `Not available` or `Not evaluated` rather than a fabricated score.
