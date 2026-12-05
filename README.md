# PulseLine

**One line for your whole health story.** PulseLine keeps a person's entire medical history (reports, prescriptions, visits, medicines) on a single timeline called the *Pulse Line*. AI agents read it, keep it up to date, and hand doctors a brief before the patient sits down.

Built for the Scaler hackathon. It runs with **no API keys**: features that need a key show *key not set* and fall back to rules.

---

## Run it (Docker, one command)

```bash
git clone <this repo> pulseline && cd pulseline
docker compose up --build
```

Open **http://localhost:3000**. That's it — Postgres, the API and the web app start together, and demo data is seeded on first boot.

Optional: `cp .env.example .env` and add free keys (Groq, ElevenLabs, Pinecone) to turn on the AI features, and ImageKit keys to store report photos and PDFs in ImageKit instead of the database. Then run `docker compose up --build` again.

## Run it without Docker

Requirements: Node 24+, pnpm 10+, a Postgres database (local, or Supabase's connection string).

```bash
pnpm install
export DATABASE_URL=postgres://user:pass@localhost:5432/pulseline
pnpm --filter @workspace/db run push                  # create tables
PORT=8080 pnpm --filter @workspace/api-server run dev # API on :8080
API_INTERNAL_URL=http://localhost:8080 PORT=3000 pnpm --filter @workspace/web run dev   # web on :3000
```

## Try the demo

A fresh database starts in **test mode**: no login needed. Each area opens as a demo persona (switch personas from the *Test mode* drawer on the landing page).

| Area | URL | Demo persona |
| --- | --- | --- |
| Patient app | `/app` | Ramesh Kumar, 61, diabetes and hypertension |
| Caregiver | `/app` (switch persona) | Priya Kumar, his daughter |
| Hospital portal | `/org` | Sunrise Multispeciality Hospital (admin, and Dr. Meera Iyer) |
| Platform admin | `/admin` | admin@pulseline.com |

Demo accounts share the password `pulseline123`. The admin password is whatever you set in `PULSELINE_ADMIN_PASSWORD`.

**A 3-minute walkthrough**

1. `/app` — home, today's medicines, AI prompts at the bottom ("Add medicines from your visit?").
2. `/app/timeline` — the Pulse Line, year by year.
3. `/app/records` — upload a report: up to 10 photos or PDFs at once (20 MB each), stored in ImageKit when its keys are set; the background agent reads it (OCR), extracts values, flags abnormal results, and puts it on the timeline.
4. `/app/ai` — tap **Call PulseLine** and just talk (see *Call mode* below), or type "What did my last sugar report say?" or "I have chest pain" to see the safety guardrail. Actions the AI wants to take appear as approval cards.
5. `/org/scan` — scan or type Ramesh's Pulse ID. A visit opens and an AI brief is generated in the background. Ask the patient's history by text or voice, then close the visit; the summary lands on the patient's timeline.
6. `/admin` — approve CarePlus Diagnostics, switch modes, edit the app layout (server-driven UI), and inspect every AI run, model fallback and eval score.

**Emergency SOS: the 2 am chest-pain walkthrough**

Open the patient app and the hospital portal side by side (two browser windows, or one normal and one private).

1. Hospital window: `/org` as Sunrise (test mode). Click *Enable emergency alert sound* once; browsers only play audio after a click.
2. Patient window: `/app`. Hold the red SOS button on the home card (or tap *SOS* in the header) and say "Papa has crushing chest pain and is sweating". Release to send. No microphone? Type it, or tap *Send SOS without words*.
3. Safety rules triage it as an emergency and offer it to the 3 nearest 24x7 hospitals at once. The patient sees each hospital with a 2-minute countdown.
4. Hospital window: a full-screen alarm shows the patient's words, the voice note, allergies, medicines, distance and location. *Accept* takes the case; the other offers are withdrawn and the patient screen turns green with the hospital's number and directions. *Can't take it*, or no answer within 2 minutes, passes the SOS to the next nearest hospital.
5. A mild symptom ("headache since morning") is not dispatched. It becomes a care request, with nearby hospitals to book a visit (`/app/care`, confirmed by the hospital under `/org/appointments`).

The demo network is six fictional Pune hospitals. Sign in to any of them at `/signin` as `desk@<slug>.demo` with password `pulseline123`:
`desk@aundhcity.demo`, `desk@deccanheart.demo`, `desk@kothrudlifeline.demo`, `desk@hinjewadiec.demo`, `desk@vimannagarmc.demo`, `desk@wakadclinic.demo` (a day clinic, never sent SOS alerts). Sunrise (the default demo hospital) is part of the network too.

**Call mode: a live voice call with the care agent**

`/app/ai` → *Voice* → **Call PulseLine**. Allow the microphone and talk as on a phone call, in English, Hindi or a mix of both; there is no button to hold. PulseLine answers in the language you just used, so you can switch mid-call.

- PulseLine detects when you finish speaking and answers in about a second. Talk over it to interrupt; playback stops at once.
- It acts like a careful triage nurse: one question at a time, uses your conditions and medicines, never diagnoses definitively, and points to 108/112 in an emergency.
- Tools run during the call and show up as cards: your records, medicines and schedule are read out; "find a hospital near me" shows hospital cards with *Call* and *Directions*; reminders, medicines and visit requests show approval cards you confirm by saying "yes, add it" or by tapping; a booked visit shows a confirmation card.
- Emergencies: a clear, current red flag ("Papa has crushing chest pain") raises the SOS immediately. Anything less clear, such as a question ("what are stroke signs?") or a negation ("no chest pain"), gets one short confirming question first. The live SOS status screen then takes over.
- Mute, end, or switch to typing at any time; the call is saved under *History* with its transcript, and each call is one traced run (`voice_call_agent`) in the admin AI console with tool calls, model, latency and duration.
- Without `ELEVENLABS_API_KEY` the button shows *Voice key not set* and typing keeps working. If the call can't connect, *Record & send* (the older voice-note mode) is offered instead.

How it works: the browser streams 16 kHz PCM from an AudioWorklet (echo cancellation and noise suppression on) over a websocket to the API at `/api/ai/voice/call` (session cookie). The API runs the pipeline with the server's keys: [ElevenLabs Scribe v2 Realtime](https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime) listens and its voice-activity commit ends each turn; the turn's language (English, Hindi or Hinglish) is detected from the words, Scribe's language code and the profile language, and the agent is told to reply in it; Groq (`openai/gpt-oss-20b` first, then the rest of the live pool on rate limits) thinks with tool calling; ElevenLabs Flash v2.5 (multilingual) speaks, streamed back as 24 kHz PCM. Talking over the agent aborts the reply in flight. Function calls are executed on the server as the signed-in patient, and tools that change data go through the same approval records as chat. No API key ever reaches the browser.

**Real phone calls: PulseLine Care rings your phone**

*Ask AI → Call my phone* on the web (also on the profile and at `/app/calls`), or the phone icon on the app's *Ask* tab. PulseLine's care agent, running on [Bolna](https://bolna.ai), calls the number on your profile now or at a scheduled time, in your profile language (English, Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati).

- It already knows your conditions, medicines, recent records and today's plan, and follows the same safety rules as the in-app assistant (no diagnoses, 108/112 for emergencies).
- Live status (connecting, ringing, on the call), cancel before it connects, and a history with summary, full transcript and the call recording.
- Up to three Bolna accounts (`BOLNA_API_KEY_1..3`). Each gets its own agent, created and kept in sync on boot. If an account is rate-limited, out of credit or busy, the call moves to the next one automatically. The admin *Settings* page shows each account's wallet, parallel-call limit, recent calls and errors, with a *Re-sync agents* button.
- Bolna trial accounts can only call **verified** numbers: add the patient's number under *Verified numbers* in each Bolna dashboard. PulseLine says so plainly when this is the problem.
- With `PULSELINE_PUBLIC_URL` set to a public https address, the agent can also use tools during the call (today's plan, medicines, record search, nearby hospitals, reminders and visit requests that wait for approval in the app, and SOS after a spoken yes) and Bolna pushes status to a webhook. Without it, calls still work and the server polls Bolna every few seconds.
- Each finished call is one traced run (`phone_call`) in the AI console and a timeline event.

## Features

- **Patient app**: onboarding, home, Pulse Line timeline, records with OCR + AI summaries, medicines and schedule, family/caregiver access, Pulse Card (QR), AI chat, live voice calls with the care agent (plus record-and-send voice notes), care requests triaged before they reach a hospital.
- **AI quick prompts (nudges)**: short questions and suggestions from the agents; important ones come back if dismissed.
- **Organizations**: hospitals, clinics, diagnostic centres and pharmacies sign up and are approved by PulseLine. Staff management, QR check-in, AI patient brief, doctor Q&A, closing summaries, care-request inbox ordered by urgency.
- **Emergency SOS**: hold-to-talk voice SOS with GPS, triaged by safety rules first, offered to the nearest 24x7 hospitals in parallel (first to accept wins, declines and timeouts roll over), live status over WebSocket with polling fallback, full-screen alarm in the hospital portal. Nearby hospitals with call, directions and appointment booking.
- **Map location picker**: patients (onboarding and Edit profile, web and app) and organizations (sign-up) set their exact spot with GPS, address search or a draggable pin on an OpenStreetMap map; the address fields fill in from the pin. Distances and SOS dispatch use live GPS first, then the saved home pin, then the last GPS fix, then the city centre. No map key is needed: address search goes through the API's rate-limited, cached proxy to OpenStreetMap Nominatim (`NOMINATIM_URL` can point at your own instance).
- **Admin console**: test/production mode (stored in the database), organization approvals, users, server-driven UI editor, AI observability (runs, steps, tool calls, tokens, cost, latency, model fallbacks) and evals with an LLM judge.
- **MCP server**: `POST /api/mcp` exposes the patient's tools to external assistants (Claude Desktop, IDEs). Write tools only create approval requests.

## How the AI works

| Piece | What it does |
| --- | --- |
| **LangGraph agents** | Care agent (guard → understand → retrieve → plan → respond), record agent (OCR → extract → index), doctor brief and Q&A, visit closing, evals. |
| **Groq** | All LLM calls. On a rate limit or error, the call moves to the next model in the pool and the model cools down. The pool follows Groq's live model list: retired models are skipped, new chat models are added as last-resort fallbacks. The order is editable in the admin console. Image OCR uses a vision-capable model (currently `qwen/qwen3.8-27b`). |
| **Guardrails** | Deterministic red-flag rules (chest pain, stroke signs, suicidal thoughts...) run before any model and cannot be overridden by it. |
| **Human in the loop** | Any tool that writes data becomes an approval card; nothing is changed until the user approves. |
| **Background worker** | A Postgres-backed job queue (`FOR UPDATE SKIP LOCKED`, retries) runs OCR, briefs, evals and judging without blocking requests. |
| **RAG** | Pinecone integrated embeddings when `PINECONE_API_KEY` is set; keyword search otherwise. |
| **Voice** | Call mode: ElevenLabs Scribe realtime listens, Groq tool-calling thinks, ElevenLabs Flash v2.5 speaks, all through the API, with barge-in, per-turn language detection and live tool cards. Record-and-send mode: ElevenLabs Scribe speech-to-text and multilingual text-to-speech. |
| **Observability** | Every run is traced: steps, LLM calls, tool calls, tokens, cost, latency, fallbacks, judge score. |

Without keys, runs are logged as `degraded` with model `rules-engine`, and responses list the missing keys.

## Repository layout

```
artifacts/
  api-server/     Express 5 API, LangGraph agents, worker, seed data
    src/ai/         agents, Groq client with model fallback, guardrails, RAG, tools (MCP), tracer, evals, voice, voiceAgent (live calls)
    src/routes/     auth, patient, records, ai, org, admin, mcp, system
    src/services/   auth/session, patient helpers, settings, server-driven UI, serializers
    src/worker/     job queue + task handlers
  web/            Next.js 16 app: landing page, /app, /org, /admin (Tailwind + shadcn/ui)
lib/
  api-spec/       OpenAPI contract (source of truth for the API)
  api-client-react/  generated React Query hooks
  api-zod/        generated Zod validators
  db/             Drizzle schema (Postgres)
docs/architecture.md   deeper design notes
```

The API contract lives in `lib/api-spec/openapi.yaml`. After editing it run `pnpm --filter @workspace/api-spec run codegen`.

## Environment

All variables are optional; see [`.env.example`](.env.example).

| Variable | Used for |
| --- | --- |
| `GROQ_API_KEY` | LLM agents, OCR, triage, summaries, evals |
| `ELEVENLABS_API_KEY` | Voice: live call mode and record-and-send (optional `ELEVENLABS_VOICE_ID` picks the voice) |
| `PINECONE_API_KEY` | Vector search over records |
| `BOLNA_API_KEY_1`, `_2`, `_3` | Real AI phone calls to the patient's phone, rotating across accounts |
| `PULSELINE_PUBLIC_URL` | Public https address: live tools and status webhook during phone calls |
| `PULSELINE_ADMIN_PASSWORD` | Admin login; required to enable production mode |
| `NOMINATIM_URL` | Optional: your own Nominatim server for address search (defaults to the public OpenStreetMap one) |
| `SESSION_SECRET` | Signs sessions (a dev default is used if unset) |
| `DATABASE_URL` | Postgres (provided by docker compose) |

## Test mode vs production mode

- **Test mode** (default for a new database): no authentication anywhere, a banner shows it, and each area runs as its demo persona.
- **Production mode**: real sign-in for every area. It can only be enabled when `PULSELINE_ADMIN_PASSWORD` is set, so the admin can always sign back in.

Switch in `/admin/settings`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).
