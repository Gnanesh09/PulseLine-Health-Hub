---
name: Bolna phone calls
description: Durable rules for the real phone-call feature: trial limits, key rotation safety, polling over webhooks.
---

- Bolna trial accounts can only call numbers verified in *that* account's dashboard. Every account must verify the patient's number, or rotation just fails on each key.
  **Why:** the first live test failed on all three keys for this reason.
- Only rotate to another account when Bolna explicitly rejected the call (rate limit, credit, auth, unverified). A timeout or 5xx on call creation has an unknown outcome: stop and tell the patient, never retry on another key.
  **Why:** a retried billable call can ring the patient twice and the first execution is lost.
  **How to apply:** any new placement path (reminders, caregiver-triggered calls) must go through the same placement function.
- Every call status change goes through a guarded update on the expected current status; cancel during placement must win and stop any call Bolna accepts afterwards.
- `scheduled_at` must carry a numeric UTC offset; "Z" is rejected.
- Polling is the source of truth; the webhook is only a hint, because the dev URL must never be made public and tools/webhook exist only when `PULSELINE_PUBLIC_URL` is set. The sweeper must filter far-off schedules before its batch limit so they never starve live calls.
