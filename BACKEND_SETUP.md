# NOVA AI — Secure Backend Setup (Part 8)

NOVA keeps all Gemini API keys strictly on the **server side**. Never place `GEMINI_API_KEY` inside `src/`, `VITE_*` variables, Capacitor Android assets, `app-debug.apk`, or GitHub.

## Architecture
- **Frontend / Android APK (`dist/`)**: Sends local commands (apps, alarms, reminders, tasks, time/date, confirmations) directly to NOVA's on-device router. Sends general questions to `POST /api/ai/chat`.
- **Backend Server (`server.ts`)**: Validates requests, enforces rate limits and CORS allowlists, calls Gemini via `@google/genai` (`ai.interactions.create` with `store: false`), and returns plain text replies with structured error codes.

## Required Environment Variables (Server Only)
| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Server-side Gemini API key (never exposed to clients) |
| `PORT` | Optional | Server port (defaults to `3000`) |
| `NODE_ENV` | Optional | Set to `production` when hosting the built backend |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-helium` (allowlisted: `gemini-helium`, `gemini-3.5-flash-lite`) |
| `ALLOWED_ORIGINS` | Optional | Comma-separated origins allowed via CORS (defaults include `https://localhost`, `capacitor://localhost`) |
| `NOVA_BACKEND_TOKEN` | Recommended for public hosting | Optional bearer token enforced via `Authorization: Bearer <token>` on `/api/ai/chat` |

## Optional Frontend / Capacitor Variable (Non-Secret)
| Variable | Purpose |
| --- | --- |
| `VITE_NOVA_API_BASE_URL` | Base URL of your separately deployed backend (e.g., `https://nova-backend.example.com`). Leave empty when frontend and backend share the same origin. |

> Never put any API key in a `VITE_*` variable — Vite embeds `VITE_*` variables into the client bundle and APK.

## Local Development
```bash
npm install
# Configure GEMINI_API_KEY in your local environment or .env (gitignored)
npm run dev
```
`npm run dev` starts `server.ts` via `tsx`, mounting Express API routes (`/api/health`, `/api/ai/status`, `/api/ai/chat`) alongside Vite middleware on port `3000`.

## Deploying the Backend Separately (for Android APK)
Because a Capacitor APK only packages static web files (`dist/`), deploy `server.ts` separately so the installed phone app can reach `/api/ai/chat`:

1. **Choose a Node 22+ host** (Cloud Run, Render, Railway, or Fly.io).
2. **Build & start commands**:
   - Build command: `npm install && npm run build`
   - Start command: `NODE_ENV=production npx tsx server.ts`
3. **Set server environment variables** in your host dashboard:
   - `GEMINI_API_KEY` (your secret key)
   - `ALLOWED_ORIGINS=https://localhost,capacitor://localhost`
   - `GEMINI_MODEL=gemini-helium`
4. **Point the Android APK to your backend** (non-secret URL only):
   - Add a GitHub repository variable/env `VITE_NOVA_API_BASE_URL=https://your-deployed-backend.example.com` when building the APK via **Build Android APK**, or build locally with `VITE_NOVA_API_BASE_URL=... npm run cap:sync`.
5. **Test endpoints**:
   - `GET https://your-deployed-backend.example.com/api/health`
   - `GET https://your-deployed-backend.example.com/api/ai/status`

## Security Safeguards
- API keys live exclusively in server `process.env`.
- Calls Gemini with `store: false` so prompts are not stored server-side.
- Request body capped at `32kb`, message capped at `1200` chars, max `8` recent history turns.
- Per-IP sliding-window rate limiting (`20/min` chat, `60/min` status) returning `429` + `Retry-After`.
- Strict CORS origin allowlist (no wildcard `*`).
- Safe error mapping (never leaks stack traces or keys) and no server-side logging of prompt text.
- No arbitrary code execution or automatic device action execution from AI output.
