---
name: Hackathon constraints
description: Non-negotiable Scaler submission rules for PulseLine and how the code honours them.
---
- `docker compose up` must serve the app on port 3000 with no `.env` and no secrets. Any feature needing a key must show "key not set", never crash.
  **Why:** Scaler evaluators run the repo as-is. **How to apply:** new integrations go through `config/env.ts` optional vars and catch `KeyMissingError`.
- Never fabricate AI runs/metrics in seeds; observability must show only real runs.
  **Why:** the user wants an honest observability story for judges and investors.
- Demo seed only runs on an empty DB (no patients). Reset by dropping the public schema, `push-force`, restart API.
- Submission also needs a ≤3 min YouTube demo and a pitch deck PDF; Expo app (SDK "58") comes after web + backend.
- Report files: ImageKit is optional. With IMAGEKIT_* keys set, files go to ImageKit as private files (signed links only, after the API's own permission check); without them they go to Postgres. Limits: 10 files per upload, 20 MB each, any number of records (user's rule, 30 Nov 2026).
  **Why:** user asked for ImageKit storage, but the no-keys boot rule still applies. **How to apply:** never make ImageKit required; never make health files public.
