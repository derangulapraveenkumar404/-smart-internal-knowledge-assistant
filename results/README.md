# Results

Generated artifacts, not source.

- `live_rag_report.json` — written by `cd server && npm run live:rag` (requires `GEMINI_API_KEY`).
  Contains per-question wall-clock and server-side latency, retrieved sources with page numbers
  and scores, permission checks, and the deletion audit.

Test metrics and evaluation summaries live in `docs/`:
- `docs/final_test_report.md`
- `docs/rag_evaluation_report.md`
- `docs/real_ai_integration_report.md`
