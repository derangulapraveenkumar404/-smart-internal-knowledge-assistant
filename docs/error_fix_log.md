# Error and Fix Log

## 2026-12-21 — Mongo connection hangs instead of failing fast
**Symptom** start-up with an unreachable database produced no error for ~30 s.
**Cause** driver default `serverSelectionTimeoutMS` (30 000) and a log line without guidance.
**Fix** `server/config/db.js`: `MONGO_CONNECT_TIMEOUT_MS` (default 10 000) plus a hint about URI/Atlas allow-list.
**Verification**
```
$ MONGO_URI=mongodb://127.0.0.1:27099/x MONGO_CONNECT_TIMEOUT_MS=3000 node server.js
MongoDB connection failed after 3000ms: connect ECONNREFUSED 127.0.0.1:27099
```
Regression: `npm test` — all pass.

---

## 2026-12-21 — Integration test failed: chunk cap not triggered
**Symptom** `documents above MAX_CHUNKS_PER_DOCUMENT are rejected...` returned 201.
**Cause** the test PDF produced exactly one chunk and the limit was 1 (`1 > 1` is false).
**Fix** the test now generates a 3-page PDF via `makeMultiPagePdfBuffer`, so the limit of 1 is genuinely exceeded.
**Verification** `npm run test:integration` → 14/14 pass; the rejected upload leaves no file on disk and marks the record `failed`.

---

## 2026-12-21 — UI smoke test blocked by Vite preview host allow-list
**Symptom** browser displayed `Blocked request. This host ... is not allowed.`
**Cause** `vite preview` only serves configured hostnames; the runtime proxy hostname was not listed.
**Decision** not a product defect. The production bundle was served with a plain static server for verification; no host allow-list was weakened in the shipped config.
**Verification** login → chat → answer → citation chip → chunk inspector all rendered correctly.

---

## Non-defects investigated and dismissed

| Observation | Verdict |
|---|---|
| `chunkPages` appeared unexported | False alarm — `module.exports.chunkPages` exists on line 93; confirmed via `require()` |
| `isFollowUpQuery` true for ≤3 words | Intentional: only used when history exists; covered by tests |
| "Invalid PDF structure" log during tests | Expected path; the test asserts a clean 400 |
| `Server error: Expected property name ...` log | Expected: malformed-JSON test asserting 400 |
| Duplicate `userId`/`visibility` filters in the Mongo fallback | Harmless narrowing of already-authorised ids; kept for defence in depth |
