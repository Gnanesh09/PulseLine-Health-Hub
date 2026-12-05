---
name: Next.js on Replit and Docker
description: Quirks of running the Next 16 web app behind the Replit proxy, in screenshots, and in Docker.
---
- Screenshot tool loads from 127.0.0.1; Next dev blocks cross-origin dev resources, so the client never hydrates (stuck on loading screens) unless `allowedDevOrigins` includes `127.0.0.1`.
- Rewrites (`/api/*` → `API_INTERNAL_URL`) are baked at `next build`. Replit production builds without it (path proxy handles /api); Docker passes it as a build arg.
- `output: standalone` with `outputFileTracingRoot` = repo root puts the server at `.next/standalone/artifacts/web/server.js`; copy `.next/static` and `public` next to it.
- Docker web build needs the shared libs' type declarations built first (`typecheck:libs`); `**/dist` is dockerignored, so next build's typecheck fails without it.
