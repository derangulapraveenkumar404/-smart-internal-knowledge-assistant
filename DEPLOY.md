# Deploying DocuMind on Render (free tier, MongoDB Atlas, no ChromaDB)

Vector search uses the built-in MongoDB fallback. Do NOT set any CHROMA_* variables.

## 1. Push to GitHub
```
git init            # skip if already a repo
git add .
git status          # confirm no .env, node_modules or dist are listed
git commit -m "DocuMind initial commit"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

## 2. MongoDB Atlas
1. Create a free M0 cluster.
2. Database Access: add a user with a strong password (letters/digits only avoids URL-encoding problems).
3. Network Access: add `0.0.0.0/0` (Render free has no fixed IPs).
4. Connect > Drivers: copy the `mongodb+srv://...` string and put a database name before the `?`, e.g. `.../documind?retryWrites=true&w=majority`.

## 3. Gemini key
Create a key at https://aistudio.google.com/apikey

## 4. Backend: Render > New > Web Service
| Field | Value |
|---|---|
| Root Directory | `server` |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Health Check Path | `/api/test` |
| Instance type | Free |

Environment variables:
| Name | Value |
|---|---|
| NODE_ENV | `production` (required) |
| MONGO_URI | your Atlas string |
| JWT_SECRET | long random value (`openssl rand -hex 32`) |
| GEMINI_API_KEY | your Gemini key |
| CLIENT_ORIGIN | set in step 6 (frontend URL) |

Do not set PORT (Render provides it) and do not set CHROMA_*.
Check: open `https://<backend>.onrender.com/api/test` -> JSON with `"database":"connected"`.

## 5. Frontend: Render > New > Static Site
| Field | Value |
|---|---|
| Root Directory | `client` |
| Build Command | `npm install && npm run build` |
| Publish Directory | `dist` |

Environment variable: `VITE_API_URL` = `https://<backend>.onrender.com/api` (must end with /api).
It is baked in at build time; after changing it, use Manual Deploy > Clear build cache & deploy.

## 6. Connect them
Backend > Environment: `CLIENT_ORIGIN` = `https://<frontend>.onrender.com` (no path). Save; it redeploys.

## 7. Test on the public URL
Register, log in, upload a small text-based PDF, ask a question about it, check the source citation, delete the document, log out.
The first request after 15 minutes idle takes about a minute (free tier wake-up).

## Common errors
- "Origin not allowed" / CORS error: CLIENT_ORIGIN doesn't exactly match the frontend URL, or NODE_ENV not set.
- Deploy fails "MongoDB connection failed": wrong password, missing DB name, or Atlas Network Access not open.
- Frontend calls localhost: VITE_API_URL not set before the build; set it and rebuild.
- Upload/ask fails: check GEMINI_API_KEY and Gemini quota in the backend logs.
- Scanned image-only PDFs are rejected (no OCR).

## Redeploy later
`git push` to main; Render redeploys automatically.
