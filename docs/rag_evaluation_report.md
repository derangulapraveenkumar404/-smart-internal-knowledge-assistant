# RAG Evaluation Report

Date: 2026-12-21

## 1. Offline retrieval metrics (executed)

`cd server && npm run eval` runs a deterministic, in-process suite with four synthetic chunks and
seven query types. It measures retrieval mathematics only — no model quality.

| Metric | Value |
|---|---|
| Mean Recall@3 | 100.0% |
| Mean Reciprocal Rank | 0.857 |
| Mean Precision@3 | 76.2% |
| Average retrieval latency | 0.023 ms (in-process, synthetic) |
| Average context build time | 0.016 ms |
| Citation filter check | PASS |
| Cosine/Chroma mapping (distance 0.2 → similarity 0.80) | PASS |

Per query: in-domain and security queries return the relevant chunk first; the multi-document and
ambiguous queries reach MRR 0.50 because the second relevant chunk lands at rank 2 — expected
behaviour of a synthetic bag-of-words fixture, not a defect.

## 2. Real vector-store retrieval (executed, ChromaDB live)

| Metric | Value |
|---|---|
| Vectors indexed | 200 (64-dim), 3 real integration documents |
| Query latency (topK 6) | median 4.7 ms, p95 6.0 ms |
| Permission filtering correctness | 9/9 live checks pass |
| Fallback to MongoDB when Chroma is empty | verified |
| Deletion removes vectors | verified (Mongo + Chroma) |

## 3. Answer quality (not measured — blocked)

Answer relevance, faithfulness and citation correctness depend on Gemini. No API key is available in
this environment, so no claims are made about answer quality. The harness that measures it is ready:

`npm run live:rag` reports, per question, the wall-clock latency, server-side timings
(`embeddingTimeMs`, `retrievalTimeMs`, `generationTimeMs`, `totalTimeMs`), retrieved sources with
page numbers and scores, plus refusal behaviour for out-of-corpus questions.

## 4. What still needs measuring with a valid key

1. End-to-end latency split (embedding vs retrieval vs generation).
2. Faithfulness of answers to retrieved passages.
3. Citation precision (does `[n]` point at the passage that supports the claim?).
4. Refusal rate for unanswerable questions.
5. Embedding quality: separation between related and unrelated documents.
