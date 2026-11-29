---
name: Emergency dispatch design
description: Reasons behind SOS rules that replit.md states without explanation.
---
- Per-emergency lock (see replit.md) exists because cancel raced with offer top-up and created live offers for a cancelled SOS.
  **How to apply:** any new transition, including voice-call escalation, takes the same lock.
- Voice-note MIME sniffing exists because notes are served on the app origin to hospital staff (stored-XSS risk).
- Demo personas ignore browser GPS so judges outside Pune still reach the seeded hospital network.
