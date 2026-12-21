# DocuMind — Smart Internal Knowledge Assistant

![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20.19%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?style=flat-square&logo=mongodb&logoColor=white)
![ChromaDB](https://img.shields.io/badge/ChromaDB-Vector_Search-FF6F00?style=flat-square)
![Gemini](https://img.shields.io/badge/Google_Gemini-%40google%2Fgenai-4285F4?style=flat-square&logo=google&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-1f7a58?style=flat-square)

A full-stack **document-grounded Q&A** application. Teams upload PDFs, the backend chunks and embeds them, and Gemini answers questions using retrieved excerpts with verifiable page citations.

This is a **portfolio MERN + RAG project**, not an enterprise product. Retrieval quality depends on the indexed documents, embedding model, and similarity threshold. It does not claim zero hallucination or 100% accuracy.

---

## Problem

Internal documents are hard to search. Keyword search misses paraphrases, and general-purpose chatbots invent answers that are not in the files. DocuMind restricts answers to retrieved PDF chunks and shows the source filename and page.

---

## Key features

- JWT registration, login, and protected APIs
- Role-aware access: private documents stay with the owner; `internal` documents are visible to authenticated users; admins can audit all documents
- PDF upload, text extraction, chunking, embeddings, MongoDB storage, optional ChromaDB indexing
- Grounded chat with collection or document filters, including multi-document selection via the document picker or Ctrl/Cmd-click
- Citation chips that open the chunk inspector
- MongoDB cosine fallback when ChromaDB is offline
- Restrained dark-neutral workspace UI with deep forest-emerald accents and Inter / Manrope / IBM Plex Mono typography

---

## Technology stack

| Layer | Stack |
| :--- | :--- |
| Frontend | React 19, Vite, CSS |
| Backend | Node.js, Express 5, Mongoose |
| Auth | JWT, bcryptjs |
| Documents | Multer, pdf-parse |
| Embeddings / LLM | Google Gemini (`@google/genai`) |
| Vectors | ChromaDB primary, MongoDB cosine fallback |

Axios and React Router are **not** used. The client uses `fetch` and view state in `App.jsx`.

---

## Architecture

```mermaid
flowchart TD
    user[User] --> ui[React Vite client]
    ui -->|JWT Bearer REST| api[Express API]
    api --> auth[Auth middleware]
    api --> docs[Document pipeline]
    api --> rag[RAG pipeline]
    docs --> pdf[PDF extract and chunk]
    pdf --> embed[Gemini embeddings]
    embed --> mongo[(MongoDB documents and chunks)]
    embed --> chroma[(ChromaDB vectors)]
    rag --> retrieve[Vector search]
    retrieve --> chroma
    retrieve --> mongo
    retrieve --> context[Context builder]
    context --> gemini[Gemini grounded generation]
    gemini --> cite[Citation validation]
    cite --> ui
```

---

## RAG pipeline

```mermaid
flowchart LR
    q[User Question] --> rw{Follow-up?}
    rw -->|Yes| rq[Contextualize Query]
    rw -->|No| emb[Gemini Embedding]
    rq --> emb
    emb --> auth[MongoDB Authorized Docs]
    auth --> intent{Overview Question?}
    intent -->|Yes: summarize / topics / roadmap| ov[Document-Scope Sampling]
    intent -->|No| vs{ChromaDB Online?}
    vs -->|Yes| ch[Chroma Cosine Query]
    vs -->|No| mg[MongoDB Cursor Cosine]
    ch --> rank[Threshold + Dedupe + Cap]
    mg --> rank
    rank --> empty{Chunks Found?}
    empty -->|No| fallback[Insufficient Evidence Message]
    empty -->|Yes| ctx[Build Fenced Context]
    ctx --> llm[Gemini System Instruction + Excerpts]
    llm --> cite[Strip Invalid Citations]
    cite --> res[Answer + Validated Sources]
```

1. User question (contextualized only for referential short follow-ups)
2. Query embedding (`gemini-embedding-001`, cached in memory with TTL)
3. Question intent classification: `overview` (summarize, list topics, roadmap, "what does this PDF tell") or `lookup`
4. Authoritative MongoDB `Document` permission filtering followed by either:
   - **overview** — chunks sampled evenly across the whole document in reading order, similarity used for display only; or
   - **lookup** — vector search (ChromaDB primary, MongoDB cursor cosine fallback)
5. Similarity threshold, text de-duplication, and per-document cap (lifted for single-document focus). For lookups only, a second relaxed pass (`RAG_RELAXED_MIN_SIMILARITY`) runs when the strict pass returns nothing
6. Context construction with source labels and character limits (larger budget for overview answers)
7. Gemini generation with `systemInstruction` separated from untrusted excerpt fences
8. Citation numbers outside the retrieved source range are stripped
9. If no document is indexed in scope, or nothing is retrievable, the API returns a fixed message and **does not** call the LLM

Overview routing exists because a single similarity cut cannot answer "summarize this document": a
generic question scores low against every specific passage, so the old pipeline returned nothing or a
single page. Measurements and the reproduction are in `docs/rag_overview_fix_report.md`.

---

## Folder structure

```
smart-internal-knowledge-assistant/
├── .github/
│   ├── ISSUE_TEMPLATE/     Bug report & feature request templates
│   ├── workflows/ci.yml    GitHub Actions CI (backend tests, lint, build)
│   └── pull_request_template.md
├── client/                 React + Vite frontend
│   ├── src/components/     Auth, Chat, Documents, Collections, Settings, Markdown
│   └── src/services/documentService.js
├── server/
│   ├── controllers/        Auth, documents, RAG
│   ├── middleware/         JWT protect, PDF upload
│   ├── models/             User, Document, DocumentChunk
│   ├── services/           PDF, chunking, embeddings, Chroma, RAG, LLM
│   ├── tests/unit/         node:test unit & integration tests
│   └── tests/evaluateRAG.js
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── LICENSE
├── README.md
└── SECURITY.md
```

---

## Authentication and authorization

- Passwords are hashed with bcrypt (cost 12)
- JWTs expire (default 7 days) and are verified on every protected route
- `authMiddleware` loads `_id`, `name`, `email`, and **`role`**
- Non-admins only retrieve chunks belonging to completed documents they own or marked `internal` (verified against MongoDB `Document` records even if ChromaDB metadata is stale)
- Visibility changes update MongoDB and attempt a ChromaDB metadata sync
- The backend is authoritative; the UI only hides controls

---

## Document ingestion

`PDF upload → magic-byte check → extract → clean → chunk → embed → MongoDB → ChromaDB → completed`

Failures mark the document `failed`, remove partial chunks, and delete the temp file. Image-only scanned PDFs are rejected; **OCR is not implemented**. Stored upload filenames are generated IDs, not the original name.

---

## Vector search

- Chroma collections are created with `hnsw:space: cosine`
- Cosine distance `d` is converted to similarity `1 - d`
- MongoDB fallback computes cosine similarity in process and caps the candidate set (`MONGO_FALLBACK_CHUNK_LIMIT`)
- Successful empty Chroma results are **not** widened by ignoring filters
- Collection and `documentIds` filters are applied in both engines

If an older Chroma collection was created with L2, scores may not match cosine. Recreate the collection or re-index after deleting `chroma_data`.

---

## Gemini integration

- Embeddings: `gemini-embedding-001` (batch upload, sequential fallback)
- Generation: `GEMINI_LLM_MODEL` with a fallback model
- Document excerpts are wrapped as untrusted data; system rules live in `systemInstruction`

---

## API

All document and RAG routes require `Authorization: Bearer <token>`.

| Method | Path | Purpose |
| :--- | :--- | :--- |
| POST | `/api/auth/register` | Create user |
| POST | `/api/auth/login` | Login |
| GET | `/api/auth/profile` | Current user |
| POST | `/api/documents/upload` | PDF ingest (`file`, `visibility`, `collectionName`) |
| GET | `/api/documents/my-documents` | Accessible documents |
| GET | `/api/documents/meta/collections` | Collection counts |
| GET | `/api/documents/:id/chunks` | Chunk inspector |
| PATCH | `/api/documents/:id` | Visibility / collection |
| DELETE | `/api/documents/:id` | Delete doc, chunks, file, vectors |
| POST | `/api/rag/ask` | Grounded question |
| GET | `/api/test` | Health check |

`POST /api/rag/ask` body:

```json
{
  "question": "What is the leave policy?",
  "topK": 4,
  "minSimilarity": 0.35,
  "mode": "grounded",
  "collectionName": "HR",
  "documentIds": ["64f1..."],
  "history": [{ "role": "user", "text": "..." }]
}
```

Modes: `grounded` | `synthesis` | `brief`.

---

## Environment variables

Copy the examples; never commit real `.env` files.

**`server/.env`**

```env
MONGO_URI=mongodb://localhost:27017/smart_knowledge_assistant
JWT_SECRET=replace_with_a_long_random_secret
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_LLM_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_MODEL=gemini-flash-latest
PORT=5000
CLIENT_ORIGIN=http://localhost:5173
CHROMA_HOST=localhost
CHROMA_PORT=8000
CHROMA_SSL=false
RAG_MIN_SIMILARITY=0.30
RAG_OVERVIEW_CHUNKS=12              # chunks sampled across the document for overview questions
RAG_MAX_CONTEXT_CHARS_OVERVIEW=48000
RAG_RELAXED_MIN_SIMILARITY=0.20     # second pass when the strict pass finds nothing

# Optional tuning
MONGO_CONNECT_TIMEOUT_MS=10000   # fail fast when the database is unreachable
MAX_CHUNKS_PER_DOCUMENT=1500     # reject oversized PDFs before embedding cost is incurred
UPLOAD_RATE_LIMIT_MAX=20         # uploads per 15 minutes per IP
AUTH_RATE_LIMIT_MAX=20           # login/register attempts per 15 minutes per IP
ALLOW_INTERNAL_SHARING=true      # false = strict per-account isolation
GEMINI_EMBED_TIMEOUT_MS=30000
GEMINI_LLM_TIMEOUT_MS=45000
MONGO_FALLBACK_CHUNK_LIMIT=2500
```

**`client/.env`**

```env
VITE_API_URL=http://localhost:5000/api
```

Get a Gemini key from [Google AI Studio](https://aistudio.google.com/).

---

## Local installation

Requires Node.js 20.19+ (or 22.13+ / 24 LTS) and MongoDB.

```bash
cd server
npm install
copy .env.example .env   # Windows
# cp .env.example .env   # macOS/Linux
# edit server/.env

npm run dev
```

```bash
cd client
npm install
copy .env.example .env   # Windows
# cp .env.example .env   # macOS/Linux
npm run dev
```

Open `http://localhost:5173`, register a user (password at least 8 characters), upload a text-based PDF, then ask a question.

### MongoDB

Local: `mongodb://localhost:27017/smart_knowledge_assistant`  
Atlas: paste the connection string into `MONGO_URI`.

### ChromaDB (optional)

```bash
pip install chromadb
chroma run --path ./chroma_data --port 8000
```

If Chroma is down, search uses MongoDB cosine similarity automatically.

### Frontend / backend startup

- Client Vite default: `http://localhost:5173`
- API default: `http://localhost:5000`

---

## Testing

From `server/`:

```bash
npm ci
npm test                 # 46 unit tests: auth, chunking, citations, retrieval, rate limiting
npm run test:integration # 16 end-to-end tests on an in-memory MongoDB
npm run test:all         # both suites (62 tests)
node tests/evaluateRAG.js
node tests/testPermissions.js   # needs a real MongoDB
```

The two ChromaDB tests inside the integration suite skip automatically when no Chroma
server is reachable (14 pass, 2 skipped).

The integration suite (`tests/integration/fullFlow.test.js`) starts an ephemeral
MongoDB with `mongodb-memory-server`, generates real PDFs with `pdf-lib`, and drives
the HTTP API: registration, login, upload, text extraction, chunking, embedding
(faked offline), retrieval, citations, visibility rules, metadata updates, deletion,
CORS and security headers. It needs **no** Gemini key and no external database.

`tests/support/stubServer.js` boots the same stack on a port for manual UI checks
(development only):

```bash
CLIENT_ORIGIN=http://localhost:5173 PORT=12001 node tests/support/stubServer.js
```

From `client/`:

```bash
npm ci
npm run lint
npm run build
```

A GitHub Actions workflow in `.github/workflows/ci.yml` runs backend syntax checks, `npm test`, `npm run eval`, ESLint, and the Vite production build on pushes and pull requests.

`evaluateRAG.js` always runs an **offline synthetic** retrieval suite (Recall@K, MRR, precision). Live Gemini timings run only when `MONGO_URI`, `GEMINI_API_KEY`, and `EVAL_USER_ID` are set.

---

## Verifying the real AI services

These scripts call the real services and never fall back to mocks. Without credentials they
print the exact blocker and exit 0, so they are safe to run anywhere.

```bash
cd server

# 1. ChromaDB (needs `chroma run --path ./chroma-data --port 8000`)
CHROMA_PORT=8000 npm run live:chroma    # vector write/query/filter/update/delete

# 2. Gemini (needs GEMINI_API_KEY in server/.env)
npm run live:gemini     # model catalogue, embedding size, semantic ordering, citations, refusal

# 3. Full stack (real Gemini + real ChromaDB + in-memory MongoDB)
npm run live:rag        # upload -> embed -> retrieve -> answer -> permissions -> delete
                        # writes results/live_rag_report.json
```

Status in this repository's last verification run (see `docs/real_ai_integration_report.md`):

| Service | Status |
|---|---|
| ChromaDB | **verified live** — 9/9 checks, query latency median 4.7 ms |
| Gemini | **blocked** — no `GEMINI_API_KEY` in this environment; request path verified up to Google's `API_KEY_INVALID` response |

Note: the default fallback model is `gemini-flash-latest`. The older value
`gemini-3.5-flash` is not part of Google's published catalogue and was corrected.

---

## RAG evaluation methodology

Offline dataset: four synthetic chunks and seven query types (in-domain, multi-document, out-of-domain, missing evidence, ambiguous, prompt-injection payload).

Measured offline:

- Recall@3
- Mean Reciprocal Rank
- Precision@3
- In-process retrieval latency (not a production SLA)

Not claimed from this suite: faithfulness, answer relevance, or citation precision on live Gemini output. Those need a labeled corpus and a running LLM.

---

## Security considerations

- PDF magic-byte check, 10MB limit, sanitized stored filenames
- Auth and ask rate limits
- CORS limited to localhost / `CLIENT_ORIGIN`
- No stack traces or `error.message` leaked to clients
- Markdown rendered through DOMPurify
- Chat sessions stored per user id in `localStorage` (still XSS-sensitive; a stolen XSS payload can read the JWT)
- Uploaded PDF text is treated as untrusted data inside prompt context fences
- Never commit `.env` files; rotate any API key or `JWT_SECRET` immediately if accidentally exposed

---

## Known limitations

- Chat history lives in the browser (`localStorage`), not MongoDB
- MongoDB fallback is in-memory cosine over a capped chunk set, not Atlas Vector Search
- No OCR for scanned image-only PDFs
- Admin role is a database field; there is no public "promote admin" UI
- Existing Chroma collections created with L2 need re-indexing for cosine scores
- Unit tests do not start MongoDB, Chroma, or Gemini

---

## Future improvements

- Persist conversations server-side
- Atlas Vector Search index
- OCR pipeline for scans
- Stronger eval harness with labeled PDFs
- HttpOnly cookie auth to reduce XSS token theft

---

## Screenshots

Run the client and capture:

1. Split-screen sign-in and registration screen
2. Chat with citation chips
3. Documents upload and status
4. Chunk inspector drawer

Place images in `docs/screenshots/` if you add them.

---

## Deployment readiness

- **Health check**: `GET /api/test` returns API and MongoDB connection status (`database: "connected" | "disconnected"`).
- **Production CORS & Proxy**: Set `NODE_ENV=production` and `CLIENT_ORIGIN=https://your-frontend-domain` on the backend. When `NODE_ENV=production`, `trust proxy` is enabled for rate limiting and wildcard `localhost` CORS origins are disabled.
- **Frontend API URL**: Build `client/` with `VITE_API_URL=https://your-api-domain/api` and serve `client/dist/` on any static host (Vercel, Netlify, Cloudflare Pages, Nginx).
- **Database & ChromaDB**: Point `MONGO_URI` to MongoDB Atlas (or managed MongoDB). If deploying ChromaDB separately, set `CHROMA_HOST`, `CHROMA_PORT`, and `CHROMA_SSL=true` when using TLS; otherwise DocuMind falls back to MongoDB cosine search.
- **Uploaded PDF Storage**: Uploaded PDFs are stored on disk under `server/uploads/`. Hosts with ephemeral filesystems lose uploaded source PDFs on redeploy/restart unless a persistent disk volume or object storage is mounted (chunk text and embeddings remain in MongoDB).

---

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [SECURITY.md](SECURITY.md).

---

## License

MIT — see `LICENSE`.
