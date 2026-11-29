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
