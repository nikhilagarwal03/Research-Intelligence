# Benchmark Results (4-Paper Corpus)

Measured against the live Docker Compose stack (`PostgreSQL 16`, `Redis 7`, `Qdrant v1.12.5`, `NestJS` API) using `openai/text-embedding-3-small` for embeddings and `openai/gpt-4o-mini` (via OpenRouter) for generation, LLM reranking, and model-assisted evaluation.

---

## 1. Corpus & Ingestion Throughput

| Document | Pages | Active Chunks |
| --- | --- | --- |
| `TRANFORMERS.pdf` (*Attention Is All You Need*) | 11 | 47 |
| `BERT.pdf` (*BERT*) | 16 | 86 |
| `RAG.pdf` (*Retrieval-Augmented Generation*) | 16 | 81 |
| `DPR.pdf` (*Dense Passage Retrieval*) | 13 | 76 |
| **Total** | **56** | **290** |

- **Total end-to-end ingestion time** (upload + PDF parsing + chunking + embedding + Qdrant upsert): **15.25s** (`0` failures).

---

## 2. Retrieval & Answer Quality (`topK = 5`, 12 Test Cases)

The benchmark dataset (`ai-rag-papers-bench`) includes **12 test cases** covering all 7 question types: `factual`, `multi_doc`, `methods_results`, `tables`, `similar_terminology`, `ambiguous`, and `unanswerable` (`shouldAbstain: true`).

| Metric | Method | BM25 | Dense | Hybrid (RRF) | Hybrid + Rerank |
| --- | --- | --- | --- | --- | --- |
| **MRR** | Deterministic | `1.000` | `1.000` | `1.000` | `1.000` |
| **MAP / Context Precision** | Deterministic | `0.950` | `0.950` | `0.950` | `0.900` |
| **Context Recall** | Deterministic | `0.950` | `0.950` | `0.950` | `0.900` |
| **Answer Coverage** | Deterministic | `0.800` | `0.800` | `0.900` | **`1.000`** |
| **Abstention Precision** | Deterministic | `0.500` | `0.500` | `0.667` | **`1.000`** |
| **Abstention Recall** | Deterministic | `1.000` | `1.000` | `1.000` | **`1.000`** |
| **Citation Precision** | Deterministic | `0.800` | `0.800` | `0.900` | **`1.000`** |
| **Citation Recall** | Deterministic | `0.700` | `0.700` | `0.800` | **`0.850`** |
| **Faithfulness** | LLM-judged (`eval-v1`) | `1.000` | `0.909` | `0.909` | **`1.000`** |
| **Answer Relevance** | LLM-judged (`eval-v1`) | `1.000` | `0.891` | `0.909` | **`1.000`** |

---

## 3. Operational Latency & Token Usage

| Operational Metric | BM25 | Dense | Hybrid (RRF) | Hybrid + Rerank |
| --- | --- | --- | --- | --- |
| **Avg Query Embedding** | Not used | `871 ms` | `782 ms` | `1,056 ms` |
| **Avg Search Time** | `49 ms` | `76 ms` | `858 ms` | `1,127 ms` |
| **Avg Reranking Time** | Not used | Not used | Not used | `2,797 ms` |
| **Avg LLM Generation** | `2,132 ms` | `2,036 ms` | `2,325 ms` | `3,823 ms` |
| **Avg Total Per-Query** | `2,182 ms` | `2,990 ms` | `3,183 ms` | `7,747 ms` |
| **Total Run Duration (12 cases + eval)** | `50.7 s` | `59.4 s` | `63.4 s` | `117.0 s` |
| **Total Input / Output Tokens** | `16,119 / 1,016` | `16,289 / 766` | `16,586 / 1,127` | `16,820 / 1,190` |
| **Errors** | `0` | `0` | `0` | `0` |

---

## 4. Key Takeaways

- **Hybrid + Rerank** achieved the highest end-to-end answer quality: **1.000 Answer Coverage**, **1.000 Citation Precision**, **0.850 Citation Recall**, **1.000 Abstention Precision/Recall**, and **1.000 Faithfulness**.
- **Hybrid (RRF)** improved Citation Precision (`0.800 → 0.900`), Citation Recall (`0.700 → 0.800`), and Answer Coverage (`0.800 → 0.900`) over standalone BM25/Dense at `3.18s` average query latency.
- **BM25** delivered the lowest search latency (`49 ms`) with `0` embedding calls, making it a strong fast baseline when exact terminology matches.
