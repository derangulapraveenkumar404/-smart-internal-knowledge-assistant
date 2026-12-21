# Contributing to DocuMind

Thank you for your interest in contributing to DocuMind.

## Development Workflow

1. Fork and clone the repository.
2. Create local environment files from the templates:
   - `server/.env.example` -> `server/.env`
   - `client/.env.example` -> `client/.env`
3. Install dependencies in `server/` and `client/` (`npm install`).
4. Make targeted changes on a feature branch.
5. Verify before opening a pull request:
   - `cd server && npm test`
   - `cd server && npm run eval`
   - `cd client && npm run lint && npm run build`

## Security & Hygiene Rules

- Never commit `.env`, API keys, JWT secrets, or personal PDF files.
- Keep unit tests runnable without external credentials (mock MongoDB/Gemini where appropriate).
- Preserve document ownership and visibility authorization boundaries in backend controllers and vector search.
