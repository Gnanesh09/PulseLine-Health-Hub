---
name: Patient home pinned sections
description: Why schedule, quick actions and Pulse Line are always at the top of patient home, regardless of UI config order
---
Schedule, quick actions and the Pulse Line preview are pinned to the top of the patient home in a fixed order; only the other sections follow the server-driven UI config order. The admin UI editor shows those three as "Pinned to top" (not draggable) and its phone preview uses the same order.
**Why:** the redesign requires home to fit on one phone screen with one clear next action; a code review flagged that the editor and the real home disagreed when the order was hard-coded only on the patient side.
**How to apply:** if you add or change a pinned section, update the shared pinned list so the editor, preview and home stay in sync.
