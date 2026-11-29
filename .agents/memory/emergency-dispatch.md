---
name: Emergency dispatch design
description: Durable decisions behind the SOS / hospital offer system.
---
- Realtime hub is in-memory and single-process; every SOS/alert screen also polls (5-10 s).
  **Why:** hackathon scope, one API container. **How to apply:** if the API is ever scaled out, move fan-out to Postgres LISTEN/NOTIFY before relying on push.
- All state changes of one emergency must run under its per-emergency advisory lock, and notifications go out only after commit.
  **Why:** a review found cancel racing with offer top-up could create live offers for a cancelled SOS. **How to apply:** any new transition (e.g. voice-call escalation) takes the same lock.
- Uploaded voice notes are served on the app origin to hospital staff, so the MIME type comes from magic-byte sniffing, never the client.
  **Why:** stored-XSS risk flagged in review.
- Demo personas ignore browser GPS so judges outside Pune still reach the seeded hospital network.
