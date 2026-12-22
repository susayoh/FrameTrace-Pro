# FrameTrace-Pro — Web Version

The web build runs the same React UI and Express server as the desktop app,
without Electron. Frame extraction/hashing happen in the browser; the server
proxies search providers and Gemini.

## Bring your own keys

No keys are baked in. Each visitor can enter their own keys in **Settings**
(SerpApi, Serper, Gemini, ImgBB, YouTube, SearXNG URL). User keys are stored
only in that browser's `localStorage` and sent to the server per-request
(e.g. `x-gemini-key` header); the server uses them for that request and never
persists them.

Alternatively, the operator can set server-side fallback keys via environment
variables (see `.env.example`) for visitors who bring none. Features whose
provider has no key (user or server) degrade gracefully.

## Run locally

Requires Node 20+ (or Bun — this repo ships `bun.lock`; `npm ci` currently
hits a pre-existing peer-dependency conflict with Vite 8, so Bun is the
reliable install path).

```bash
bun install
cp .env.example .env   # optional; fill in any server fallback keys

# Development (Vite middleware + API on one port)
bun run dev            # http://localhost:3000

# Production
bun run build:web      # vite build + esbuild server bundle
bun run start:web      # NODE_ENV=production node dist-server/server.mjs
```

`PORT` and `HOST` env vars control the listen address (defaults `3000` /
`0.0.0.0`). In production the server serves the built UI from `dist/` with
SPA fallback and exposes `GET /api/health` for healthchecks. Set
`PUBLIC_BASE_URL` to your public origin so reverse-image providers can fetch
hosted frame images.

## Deploy

Any host that runs a long-lived Node process works (Render, Railway, Fly.io,
a VPS). Build command: `bun install && bun run build:web`. Start command:
`bun run start:web`. Set the env vars from `.env.example` in the host
dashboard; the host's injected `PORT` is honored automatically.

A `Dockerfile` is included:

```bash
docker build -t frametrace-web .
docker run -p 3000:3000 --env-file .env frametrace-web
```

## Desktop-only features on web

Electron bridge calls (auto-updater, folder picker, trash-files) are guarded
and simply unavailable in the browser; file tools work via uploads. The
desktop build (`bun run build:exe`) is unchanged.
