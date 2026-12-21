# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **DocuMind**, please report it responsibly rather than opening a public GitHub issue.

1. Open a private security advisory on GitHub (if enabled on the repository) or contact the repository maintainer directly.
2. Include a clear description of the vulnerability, reproduction steps, affected files or endpoints, and potential impact.
3. Allow reasonable time for investigation and remediation before public disclosure.

## Security Architecture Notes

- **Authentication & Authorization**: JWT tokens are verified via `authMiddleware.js`, passwords are hashed with `bcryptjs` (cost 12), and vector retrieval enforces MongoDB `Document` ownership and `visibility` (`private` vs. `internal`) authoritatively.
- **File Uploads**: Only PDFs passing MIME checks, `%PDF-` magic-byte verification, and the 10 MB size cap are accepted. Filenames are sanitized and stored under generated IDs.
- **Prompt & XSS Protection**: Uploaded document text is delimited as untrusted data outside system instructions, citation indices are validated against retrieved chunks, and Markdown output is sanitized with `DOMPurify`.
- **Secrets Management**: Never commit `.env` files, `GEMINI_API_KEY`, `MONGO_URI`, or `JWT_SECRET`. Rotate any credential immediately if accidentally exposed.
