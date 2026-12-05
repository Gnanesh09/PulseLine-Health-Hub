---
name: API validation and approval dedupe rules
description: Why empty edits are 400s, how pending approvals are deduped, and why old SOS alerts are retired
---
- An empty PATCH body must be a 400, never a 500. The global error handler owns this, so routes don't need their own guards. Upserts are the exception: an empty conflict update is still an SQL error and needs a guard.
  **Why:** several routes returned 500 on `{}` before the bug sweep.
- Pending approvals are deduped only when tool, title AND arguments are identical. Titles leave out details (an appointment title has the time but not the hospital).
  **Why:** a title-only match once made a spoken "yes" run an older booking for the wrong hospital. Repeated calls about the same symptom used to pile up identical cards.
- When a new SOS starts or a new emergency alert is posted, older emergency alerts are retired for good, including their resurface timers. Critical alerts resurface after a dismiss, so just dismissing them is not enough. Regression check: `check:dedupe`.
