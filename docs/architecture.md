# PulseLine architecture

```
 Browser (Next.js: /, /app, /org, /admin)
        |  /api/*  (same origin; Next rewrite in Docker, path proxy on Replit)
        v
 Express API ── session (JWT cookie or Bearer) ── test/production mode guard
   |-- routes: auth, patient, records, ai, org, admin, mcp, system
   |-- LangGraph agents ── Groq (model pool + fallback) ── guardrails
   |                    └─ RAG: Pinecone or keyword search
   |-- voice: ElevenLabs Scribe (listen) + Groq tools (think) + ElevenLabs TTS (speak)
   |-- worker: Postgres job queue (record_analyze, encounter_summary, eval_run, judge_run)
   v
 Postgres (Drizzle) — users, orgs, records + file bytes, timeline, nudges,
                      encounters, care requests, conversations, agent actions,
                      ai_runs, llm_calls, evals, settings, ui_configs
```

## Key decisions

- **Auth lives in the API** (bcrypt + JWT), not a hosted auth service. Organization admins create and manage staff credentials, and the stack must run in Docker with no external accounts.
- **Mode is data, not config.** `system_settings.mode` is read on every guarded request. Test mode lets each area fall back to its demo persona; production requires sign-in. Production can't be enabled without `PULSELINE_ADMIN_PASSWORD`.
- **Files are stored in Postgres** (`record_files.data`, bytea), so a single database backup holds everything and Docker needs no object store.
- **Async AI without extra infrastructure.** Jobs sit in `agent_tasks`; workers claim them with `FOR UPDATE SKIP LOCKED`, retry with backoff, and record the resulting `runId`. The UI polls `/api/ai/tasks/:id`.
- **Model fallback.** `ai/groq.ts` walks the admin-configured pool. A 429 puts that model on cooldown (from `retry-after`) and the call continues with the next model; every attempt is stored in `llm_calls`.
- **Voice is a pipeline we own.** A live call is browser PCM -> ElevenLabs Scribe realtime (VAD commit = end of turn) -> Groq tool-calling agent -> ElevenLabs streaming TTS -> browser PCM, all in `ai/voiceAgent/session.ts`. Owning each hop lets barge-in abort the exact LLM request and audio stream in flight, keeps approvals and guardrails identical to chat, and lets each turn reply in the language the patient just used (`ai/language.ts`).
- **Safety before models.** `ai/guardrails.ts` matches red-flag patterns first. An emergency short-circuits the care agent graph; the LLM triage can only raise urgency, never lower it below the rule result.
- **Human in the loop.** Agents propose write tools as `agent_actions`; only `/api/ai/actions/:id/decision` executes them. The MCP endpoint follows the same rule.
- **Server-driven UI.** `ui_configs` holds per-surface sections and nav items. The apps fetch `/api/ui/config/:surface` and render in that order, so the admin can reorder or hide sections without a deploy.
- **Observability and evals.** Each agent run is an `ai_runs` row with steps, tool calls, tokens, cost and latency. `judge_run` scores real runs with an LLM judge; `eval_run` replays golden cases (triage safety, extraction, grounding).
