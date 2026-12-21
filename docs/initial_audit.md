# DocuMind — Final Audit Report

Date: 2026-12-21
Scope: full review of the DocuMind codebase (server, client, models, services, tests, CI).
Baseline: `DocuMind-render-ready.zip` (kept unmodified in the workspace root as the original).

## 1. What was reviewed

| Area | Files |
|---|---|
| Entry point / middleware | `server/server.js`, `middleware/authMiddleware.js`, `middleware/uploadMiddleware.js` |
| Routes | `routes/authRoutes.js`, `routes/documentRoutes.js`, `routes/ragRoutes.js` |
| Controllers | `authController.js`, `documentController.js`, `ragController.js` |
| Services | `pdfService`, `textCleaningService`, `chunkingService`, `embeddingService`, `llmService`, `contextService`, `vectorSearchService`, `chromaService` |
| Models / utils | `User`, `Document`, `DocumentChunk`, `jwt`, `validateAuth`, `rateLimit`, `citations`, `pdfSignature`, `safeClientError` |
| Client | `App.jsx`, all 10 components, `services/documentService.js` |
| Tooling | `package.json` scripts, `.github/workflows/ci.yml`, `.env.example`, `README.md`, `DEPLOY.md` |

## 2. Findings and status

| # | Problem | File | Severity | Status |
|---|---|---|---|---|
| 1 | Mongoose used the 30 s default selection timeout; an unreachable DB looked like a silent hang and the log gave no cause | `server/config/db.js` | Medium | **Fixed** — `MONGO_CONNECT_TIMEOUT_MS` (default 10 s) + actionable message |
| 2 | Uploads had no dedicated rate limit, only the global 120 req/min API limiter | `server/routes/documentRoutes.js` | Medium | **Fixed** — `UPLOAD_RATE_LIMIT_MAX` (default 20 per 15 min per IP), applied *before* Multer writes to disk |
| 3 | No cap on chunks per document: a large PDF could trigger thousands of paid embedding calls | `server/controllers/documentController.js` | Medium | **Fixed** — `MAX_CHUNKS_PER_DOCUMENT` (default 1500), rejected before embedding, document marked failed, file removed |
| 4 | No graceful shutdown; `SIGTERM` on Render killed in-flight requests and left Mongo connected | `server/server.js` | Low | **Fixed** — closes HTTP server + Mongo, 10 s hard exit |
| 5 | `setSelectedDocumentId()` called *inside* a `setSessions` updater (impure updater, double-invoked under StrictMode) | `client/src/App.jsx` | Medium | **Fixed** — state computed outside the updater |
| 6 | Visibility toast always claimed success even when the PATCH failed | `client/src/App.jsx`, `DocumentsView.jsx` | Low | **Fixed** — `handleUpdateDocument` returns a boolean |
| 7 | Markdown export revoked the object URL immediately after `click()` and never attached the anchor to the DOM | `client/src/App.jsx` | Low | **Fixed** |
| 8 | `navigator.clipboard.writeText()` rejection was unhandled | `client/src/components/ChatView.jsx` | Low | **Fixed** — guarded with a failure toast |
| 9 | UI asserted a fixed "3,072D" embedding size regardless of provider | `App.jsx`, `ChunkInspectorModal.jsx` | Low | **Fixed** — neutral wording |
| 10 | Tests stopped at unit level; no proof that upload → extract → chunk → store → retrieve → answer worked | `server/tests` | High | **Fixed** — 14 end-to-end tests against a real (in-memory) MongoDB |
| 11 | `isFollowUpQuery` treats ≤3-word questions as follow-ups | `ragService.js` | Info | **Kept** — only applied when history exists; covered by tests |
| 12 | Live Gemini, ChromaDB and Render paths | — | Info | **Unverified** — no credentials/services; see test report |

## 3. Security review

Present and verified: bcrypt cost 12; JWT with explicit secret check; generic login
failure messages; validation on every route; ObjectId validation; `$`-operator injection
rejected in RAG filters; uploads validated by magic bytes (`%PDF-`), not just extension;
`filePath` and embeddings never returned to clients; HTML sanitised with DOMPurify and
shell-escaped before `marked` runs; `rel="noopener noreferrer"` forced on links;
prompt-injection fencing around document context; CORS allow-list; security headers;
JSON body limit; rate limiting; no secrets in the repo or archive.

Accepted risks: JWT in `localStorage` (XSS would expose it — inherent to this
architecture), no account lockout beyond IP rate limiting, no per-user storage quota.

## 4. Architecture

Flow preserved: `routes → controllers → services → models`. `vectorSearchService`
performs the authoritative permission check against `Document` records before querying
either vector store, and falls back from ChromaDB to MongoDB cosine search. No working
feature was removed; changes are additive or localised.
