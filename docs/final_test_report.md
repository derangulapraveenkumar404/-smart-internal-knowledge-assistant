# Final Test Report

Date: 2026-12-21
Environment: Linux container — Node.js v24.22.3, npm 12.2.2, ephemeral MongoDB 8.3.16 (mongodb-memory-server)

## Passed (actually executed)

| Check | Command | Result |
|---|---|---|
| Server dependency install | `npm ci` / `npm install` | exit 0 |
| Client dependency install | `npm install` | exit 0 (148 packages) |
| Unit tests | `npm test` | **46 passed, 0 failed** |
| Integration tests (real MongoDB, + live ChromaDB) | `npm run test:integration` | **16 passed, 0 failed** (14 pass / 2 skipped when ChromaDB is not running) |
| Combined suite | `npm run test:all` | **62 passed, 0 failed** |
| Live ChromaDB verification | `npm run live:chroma` | **9/9 checks pass** |
| Live Gemini verification | `npm run live:gemini` | **BLOCKED** — no `GEMINI_API_KEY`; request path reaches Google (`API_KEY_INVALID`) |
| Full-stack live RAG | `npm run live:rag` | **BLOCKED** — same missing key; exits early with a clear message instead of reporting fake passes |
| Offline RAG evaluation | `npm run eval` | Mean Recall@3 100%, MRR 0.857, Precision@3 76.2%, citation filter PASS |
| Client production build | `npm run build` | exit 0, 30 modules, ~115 kB gzipped |
| Client lint | `npx eslint .` | exit 0, no findings |
| Server syntax | `node --check` on every source file | exit 0 |
| Server boot with unreachable DB | `MONGO_CONNECT_TIMEOUT_MS=3000 node server.js` | fails in ~3 s with actionable message |
| Graceful shutdown | `SIGTERM` to running server | closes listener + Mongo, exits 0 |

### What the integration suite actually proves

An ephemeral MongoDB is started, real PDFs are generated with `pdf-lib`, and the HTTP API
is driven end to end:

1. `/api/test` reports `database: connected`.
2. Register → login → invalid password rejected → `/auth/profile` returns the user.
3. Anonymous access to `/documents/my-documents` → 401.
4. PDF upload → text extracted, ≥1 chunk stored with a 128-d vector, `filePath` absent from the response, embeddings absent from `/chunks`.
5. Non-PDF bytes named `.pdf` → 400 and no file left in `uploads/`.
6. `/rag/ask` → grounded answer, ≥1 source, `sourceEngine: MongoDB`, metrics populated.
7. `internal` document visible to a second user; `private` document hidden (list, chunks 403, delete 403, patch 403).
8. Owner PATCH updates document **and** all chunk metadata; collection filter scopes retrieval correctly (in-scope → hits, unknown collection → 0 sources).
9. DELETE removes document, chunks and the file on disk.
10. Malformed ids/payloads → 400; short password → 400.
11. Chunk cap rejects oversized documents without leaving artifacts.
12. CORS: localhost dev origin allowed, `https://evil.example.com` → 403.
13. Security headers present; unknown `/api/*` → JSON 404.

### Browser UI verification (Gemini stubbed, real MongoDB)

The production bundle was served and driven in a headless browser:
login with a seeded account → dashboard shows 1 document / 1 collection → question sent →
answer rendered with an inline `[1]` citation chip → "Grounded in 1 document citations"
expander → citation chip opened the Vector Inspection drawer showing page 1 and the chunk text.

## Not executed (unverified — reported honestly)

| Check | Why | What is needed |
|---|---|---|
| Live Gemini embeddings and generation | No `GEMINI_API_KEY` in this environment | A key in `server/.env`; then `npm run live:gemini` and `npm run live:rag` |
| ChromaDB vector path | **now verified** — local ChromaDB 1.5.9 was started and tested | nothing further |
| Real (non-stubbed) UI answering | Requires Gemini | same as above |
| Render deployment | External platform | follow `DEPLOY.md` |
| Multi-user concurrency / load testing | Out of scope for this pass | — |

## Notes

- The integration suite downloads a MongoDB binary on first run (~87 MB) and needs outbound network; it is therefore a separate CI job.
- No secrets, `.env` files, `node_modules`, or build output are included in the delivery archive.

---

## Addendum — 2026-12-21 (RAG overview retrieval fix)

Suite grew from 62 to 72 tests. Command: `npm run test:all`.

| Run | Result |
|---|---|
| ChromaDB 1.5.9 running (`CHROMA_HOST=localhost CHROMA_PORT=8000`) | **72 pass, 0 fail, 0 skipped** |
| ChromaDB stopped | 70 pass, 0 fail, 2 skipped (the two Chroma-only tests skip by design) |
| Client `npm run build` | pass (Vite, 171 ms) |
| Client `npx eslint .` | clean |

New tests added in this pass:

| Test | Type | What it proves |
|---|---|---|
| `overview questions are detected` (and 2 sibling cases) | unit | intent classifier separates overview from lookup phrasing |
| `routes overview questions to document-scope retrieval` | unit | overview questions never fall through to narrow similarity search |
| `overview questions retrieve document-wide context instead of a single passage` | integration | 5 real question strings now return ≥6 sources spanning ≥6 pages from an 8-page PDF |
| `specific questions still resolve to the matching page` | integration | "Explain dynamic programming" still returns page 8 only |
| `overview retrieval never exposes another user's private document` | security | the new retrieval path honours ownership |
| `an empty scope reports that no documents are indexed` | integration | distinct, accurate message instead of a misleading one |
| `duplicate uploads are rejected with 409 and no extra document is stored` | integration | SHA-256 dedupe works and leaves no orphan record |
| `ALLOW_INTERNAL_SHARING=false isolates every account` | security | strict isolation mode hides internal documents from listing *and* retrieval, and restores when re-enabled |

Reproduction evidence for the original bug (0 chunks for 3 of 5 broad questions, 1 of 8 pages for
"summarize") is recorded in `docs/rag_overview_fix_report.md`.

Still not verified in this environment: real Gemini answer text (no `GEMINI_API_KEY`). The retrieval,
citation mapping, and refusal logic are covered with deterministic stubs; only the model's prose is
untested.
