# Real AI Integration Report

Date: 2026-12-21
Environment: Linux container, Node.js v24.22.3, ChromaDB 1.5.9 (local server), MongoDB 8.3.16 (in-memory for tests)

## 1. Environment inventory

| Variable / service | Status | Consequence |
|---|---|---|
| `GEMINI_API_KEY` | **missing** | Real embeddings and answer generation cannot be executed |
| `GEMINI_LLM_MODEL` | defaults to `gemini-3.5-flash-lite` (exists in Google's catalogue) | — |
| `GEMINI_FALLBACK_MODEL` | was `gemini-3.5-flash` (**does not exist**), now `gemini-flash-latest` | Fixed, see §3 |
| `MONGO_URI` | not set; in-memory MongoDB used for verification | Full DB behaviour verified |
| ChromaDB | **installed and run locally** (`chroma run --port 8000`) | Vector path verified for real |
| Outbound HTTPS to `generativelanguage.googleapis.com` | reachable | Only credentials are missing |

## 2. Gemini: BLOCKED — exact blocker

No Gemini API key exists in this environment, and no key can be created without a Google account.
Running the verification script without a key prints:

```
BLOCKED: GEMINI_API_KEY is not set.
Add it to server/.env and re-run: node tests/live/geminiLive.js
```

To prove that everything up to the credential boundary works, the scripts were also run with a
deliberately invalid key. The request reached Google and Google answered:

```
{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.",
"status":"INVALID_ARGUMENT","details":[{"@type":".../ErrorInfo","reason":"API_KEY_INVALID",
"domain":"googleapis.com"}]}}
```

That confirms DNS, TLS, endpoint and request construction are correct and that the application
surfaces provider errors without leaking the key. It does **not** verify embeddings or answer
quality — that requires a valid key.

## 3. Bug found and fixed: invalid default fallback model

Google's published model catalogue (fetched from `ai.google.dev/gemini-api/docs/models`) lists
`gemini-3.5-flash-lite` but **no** `gemini-3.5-flash`. The previous default meant that whenever the
primary model failed (quota, outage), the fallback would have failed with a 404 and the whole
answer would have been dropped.

- `server/services/llmService.js`: fallback default is now `gemini-flash-latest` (a documented alias
  that always resolves to the current Flash model).
- `server/.env.example`, `README.md`: same change.
- `server/tests/live/geminiLive.js`: new first check lists the models visible to the key and fails if
  the configured primary, fallback, or `gemini-embedding-001` is unavailable.

## 4. ChromaDB: VERIFIED LIVE (9/9 checks)

Started a real ChromaDB server and ran `server/tests/live/chromaLive.js` against it:

| Check | Result |
|---|---|
| Upsert chunks with metadata | PASS |
| Owner sees own private + internal chunks, never another user's private chunk | PASS |
| Colleague sees own private + internal chunks | PASS |
| Cosine score equals `1 - distance` and results are ordered | PASS |
| `documentId` filter | PASS |
| Collection filter (page numbers preserved) | PASS |
| Metadata update (internal → private) hides the chunk from non-owners | PASS |
| Document deletion removes vectors | PASS |
| Admin bypasses visibility filtering | PASS |

Measured query latency (200 vectors, 64 dimensions, topK = 6, local server): **median 4.7 ms, p95 6.0 ms**.

The integration suite also gained two ChromaDB tests (vector write on upload + engine reported as
`ChromaDB`; and per-document results) plus a fallback test. With ChromaDB stopped those tests skip:
14 pass, 2 skipped, 0 fail.

## 5. Bug found and fixed: silent empty result from ChromaDB

`services/vectorSearchService.js` returned the ChromaDB result as soon as the call succeeded, even
when the array was empty. A document indexed while ChromaDB was offline would therefore be
**unsearchable once ChromaDB came back online**, with no error.

Fix: an empty ChromaDB result now falls through to the MongoDB vector path. Regression test
`retrieval falls back to MongoDB when ChromaDB holds no vectors` deletes the Chroma collection and
asserts the answer is still produced from MongoDB vectors (`sourceEngine: "MongoDB"`).

## 6. How to complete the Gemini verification

```bash
cd server
cp .env.example .env
# set GEMINI_API_KEY=<your key>
npm run live:gemini     # embeddings, semantic ordering, citations, refusal
npm run live:rag        # full stack: upload -> embed -> retrieve -> answer -> delete
npm run live:chroma     # optional, needs `chroma run --port 8000`
```

Expected outcome with a valid key: all checks pass and `results/live_rag_report.json` contains
per-question latency, retrieved sources with page numbers, and the deletion audit.
