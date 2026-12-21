# Changelog

## [Unreleased] — 2026-12-21 (RAG overview retrieval fix, isolation switch, dedupe)

### Fixed
- **RAG refused broad questions** ("What does this PDF tell?", "Summarize this document.",
  "Which topics should I learn?"). Root cause: every question went through one top-K similarity
  search with a similarity floor, so overview questions returned 0 chunks or 1 chunk out of the
  whole document, and the service returned the canned insufficient-evidence answer. Overview
  questions are now detected and answered from document-wide context. See
  `docs/rag_overview_fix_report.md` for the reproduction and measurements.
- `server/controllers/documentController.js`: hashing used `fs.promises.readFile` while the file
  imported `fs/promises`, so the hash silently failed and duplicate detection never ran.
- `server/controllers/documentController.js`: duplicate lookup is now best-effort; a failed lookup
  logs a warning instead of blocking ingestion.
- `server/tests/integration/fullFlow.test.js`: auth registration failures were invisible (helper
  returned `undefined`), which surfaced later as confusing 401s.

### Added
- `server/services/queryIntentService.js`: overview vs lookup question classification.
- `server/services/vectorSearchService.js`: `fetchOverviewChunks` (even sampling across a document
  in reading order), `buildAuthorizedDocFilter`, `countAuthorizedDocuments`.
- `server/utils/visibility.js`: one shared authorization rule for document listing, chunk access and
  retrieval, replacing two copies that could drift apart.
- `ALLOW_INTERNAL_SHARING` (default `true`): set to `false` for strict per-account isolation, where
  "internal" documents are no longer readable by other users.
- Duplicate upload detection: SHA-256 of the uploaded bytes per user; re-uploading the same file
  returns `409` with the existing document id.
- `AUTH_RATE_LIMIT_MAX`, `RAG_OVERVIEW_CHUNKS`, `RAG_RELAXED_MIN_SIMILARITY`,
  `RAG_MAX_CONTEXT_CHARS_OVERVIEW` environment variables, documented in `.env.example`.
- Answer metrics now include `queryIntent`, `retrievalMode` and `contextChars`.
- Tests: intent classification, overview routing, document-wide coverage, page-correct lookups,
  overview authorization, empty-scope messaging, duplicate rejection, strict isolation. Suite is
  now 72 tests.

### Changed
- Frontend defaults: `topK` 4 → 6, `minSimilarity` 0.35 → 0.25; settings hint explains overview
  behaviour.
- `server/services/contextService.js`: `buildContext(results, { maxChars })` — budget configurable
  per call (overview answers get a larger budget).

### Verified
- `npm run test:all` → 72/72 pass with ChromaDB running; 70 pass / 2 skipped with it stopped.
- Client `npm run build` passes; ESLint clean.
- Gemini answer generation: **not verified** (no `GEMINI_API_KEY` in this environment).

## [Unreleased] — 2026-12-21 (live-service verification pass)

### Fixed
- `server/services/vectorSearchService.js`: an empty ChromaDB result no longer short-circuits
  retrieval. Documents indexed while ChromaDB was offline are now found through the MongoDB
  vector path instead of silently disappearing.
- `server/services/llmService.js`: default fallback model was `gemini-3.5-flash`, which is not in
  Google's published catalogue; it is now `gemini-flash-latest`. Previously, any primary-model
  failure (quota/outage) would have produced a 404 and dropped the answer entirely.
- `server/.env.example`, `README.md`: same model-default correction.

### Added
- `tests/live/chromaLive.js` (`npm run live:chroma`): 9 live checks against a real ChromaDB server
  (upsert, permission filtering, score mapping, filters, metadata update, deletion, admin bypass).
- `tests/live/geminiLive.js` (`npm run live:gemini`): model-catalogue preflight, embedding dimension
  and latency, batch embeddings, semantic ordering, grounded citation, refusal check.
- `tests/live/ragLive.js` (`npm run live:rag`): full-stack real-service run — upload, embedding,
  retrieval, answer, citations with page numbers, permission boundary, deletion cleanup; writes
  `results/live_rag_report.json`.
- Two ChromaDB integration tests in `tests/integration/fullFlow.test.js` (auto-skip when the server
  is down) plus a MongoDB fallback regression test. Suite is now 62 tests.
- `docs/real_ai_integration_report.md`, `docs/rag_evaluation_report.md`.

### Verified
- `npm run test:all` → 62/62 pass (ChromaDB running) · 14 pass / 2 skipped (ChromaDB stopped).
- `npm run live:chroma` → 9/9 pass; query latency median 4.7 ms, p95 6.0 ms (200 vectors, topK 6).
- ChromaDB deletion and metadata updates propagate; permission filtering matches MongoDB behaviour.
- Gemini live checks: **blocked** (no API key). Request path confirmed against Google's API.

### Fixed
- `server/config/db.js`: `MONGO_CONNECT_TIMEOUT_MS` (default 10 s) so an unreachable
  database fails fast with an actionable message instead of hanging ~30 s.
- `client/src/App.jsx`: removed a state update inside a `setSessions` updater
  (`handleToggleDocument`); document-selection changes are now computed outside the updater.
- `client/src/App.jsx`: `handleUpdateDocument` reports success, so
  `DocumentsView` no longer shows "visibility updated" after a failed PATCH.
- `client/src/App.jsx`: Markdown export now attaches the anchor to the DOM and revokes the
  object URL after the download starts.
- `client/src/components/ChatView.jsx`: clipboard failures are caught and surfaced.
- `client/src/App.jsx`, `ChunkInspectorModal.jsx`: removed hardcoded "3,072D" claims.
- `server/server.js`: graceful shutdown on `SIGTERM`/`SIGINT` (HTTP server + Mongo).

### Added
- Upload rate limit (`UPLOAD_RATE_LIMIT_MAX`, default 20 per 15 min per IP) applied before
  the file is written to disk.
- Per-document chunk cap (`MAX_CHUNKS_PER_DOCUMENT`, default 1500) to bound embedding cost;
  rejected uploads are marked `failed` and their file removed.
- End-to-end integration suite (`tests/integration/fullFlow.test.js`, 14 tests) running on
  an in-memory MongoDB with generated PDFs.
- `tests/support/stubServer.js` dev helper for manual UI checks without Gemini.
- Rate-limiter unit tests (`tests/unit/rateLimit.test.js`).
- `test:integration` and `test:all` npm scripts; CI job for the integration suite.
- `docs/initial_audit.md`, `docs/error_fix_log.md`, `docs/final_test_report.md`.

### Verified
`npm run test:all` → 60/60 pass · `npm run eval` → offline suite passes ·
client `npm run build` + `npx eslint .` clean · browser UI flow checked end to end.
