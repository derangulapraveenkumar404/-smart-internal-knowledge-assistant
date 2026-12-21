# RAG "insufficient information" fix — root cause and repair

Date: 2026-12-21

## Symptom

Uploading `DSA_Questions_By_Topic.pdf` and asking broad questions returned:

> The retrieved documents do not contain sufficient information to answer this question.

Affected questions: "What does this PDF tell?", "Which topics should I learn?", "Summarize this document.", "Explain the important topics.", "Give me a learning roadmap based on this PDF."

Specific questions ("Explain dynamic programming") worked.

## Diagnosis

The ingestion pipeline was healthy: extraction, cleaning, chunking, embeddings, chunk storage, page numbers, and authorization all behaved correctly. An 8-page, 8-topic test PDF produced 8 chunks across 8 pages, and those chunks were retrievable.

The defect was in **retrieval strategy**, not in storage. `ragService` always ran a single top-K cosine similarity search with a similarity floor (0.35 from the UI, `RAG_MIN_SIMILARITY` on the server), plus a relative floor of `max(minSimilarity, bestScore × 0.65)` inside `dedupeAndRank`.

An overview question has almost no lexical or semantic overlap with any single passage, so:

- "Which topics should I learn?" and "Explain the important topics" returned **0 chunks** → the code short-circuited to the canned refusal.
- "Summarize this document." returned **1 chunk of 8** (page 7) → the model saw roughly 1/8 of the document and correctly judged the evidence insufficient.

Reproduced before the fix, with a deterministic 8-page DSA fixture (`topK=4`, `minSimilarity=0.35`):

| Question | Chunks | Pages |
|---|---|---|
| What does this PDF tell? | 0 | – |
| Which topics should I learn? | 0 | – |
| Summarize this document. | 1 | 7 |
| Explain the important topics. | 0 | – |
| Give me a learning roadmap… | 0 | – |
| Explain dynamic programming. | 1 | 8 |

Similarity search answers "find the passage that matches these words". Summarisation, topic listing, and roadmaps need **coverage** of the document, which is a different retrieval objective.

## Fix

1. **`services/queryIntentService.js` (new)** — classifies a question as `overview` or `lookup`. Overview covers summarise/summary/overview/outline/TL;DR, "what does this PDF tell", topic and key-point listings, roadmap/study-plan/curriculum, and where-to-start phrasing. A negative lookahead keeps "What does the paper say about antenna tilt?" classified as a lookup.

2. **`services/vectorSearchService.js`** — adds `fetchOverviewChunks`, a document-scope retriever. For each authorized document in scope it samples chunks evenly across the document (bounded by `MAX_OVERVIEW_DOCUMENTS` and `MAX_OVERVIEW_SCAN_PER_DOCUMENT`), keeps document reading order, and computes real cosine scores for display. It does not apply the similarity floor. Also adds `buildAuthorizedDocFilter` and `countAuthorizedDocuments`.

3. **`services/ragService.js`** — routes overview questions to `fetchOverviewChunks`, falls back to similarity search, then to one bounded relaxed pass (`RAG_RELAXED_MIN_SIMILARITY`, default 0.20). Responses now report `queryIntent`, `retrievalMode`, and `contextChars`. A distinct message is returned when no document is indexed in scope.

4. **`services/contextService.js`** — context budget is configurable per call (`maxChars`), with a larger default for overview answers (`RAG_MAX_CONTEXT_CHARS_OVERVIEW`, 48000 characters) so sampled chunks are not truncated away.

5. **Frontend defaults** — `topK` 4 → 6, `minSimilarity` 0.35 → 0.25, and the settings hint explains that overview questions bypass the floor.

After the fix, same fixture and same request parameters:

| Question | Mode | Chunks | Pages |
|---|---|---|---|
| What does this PDF tell? | overview | 8 | 1–8 |
| Which topics should I learn? | overview | 8 | 1–8 |
| Summarize this document. | overview | 8 | 1–8 |
| Explain the important topics. | overview | 8 | 1–8 |
| Give me a learning roadmap… | overview | 8 | 1–8 |
| Explain dynamic programming | similarity | 1 | 8 |
| What is the capital of France? | relaxed | 2 | 1,7 (scores 0.27 — weak) |

## What this does and does not prove

- Proven: overview questions now receive document-wide context, and specific questions still resolve to the correct page.
- Proven: overview retrieval obeys the same authorization filter as similarity search. A stranger asking "Summarize this document." never receives another user's private document (test `overview retrieval never exposes another user's private document`).
- Not proven here: answer quality. The automated tests use deterministic stub embeddings and a stub LLM, so they verify plumbing, routing, and citations, not Gemini's prose. A real end-to-end answer check requires `GEMINI_API_KEY`, which is not present in this environment.

## Note on the high-scoring "capital of France" case

The relaxed pass returns weak matches (top score 0.27) for out-of-corpus questions instead of refusing immediately. The system prompt instructs the model to refuse when excerpts do not establish a fact, so the final answer should still be a refusal. With the stub LLM the test cannot check that, so this remains a prompt-dependent behaviour. Set `RAG_RELAXED_MIN_SIMILARITY` equal to `RAG_MIN_SIMILARITY` to disable the relaxed pass entirely.
