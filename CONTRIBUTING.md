# Contributing to PulseLine

## Workflow

1. Change the API contract first: `lib/api-spec/openapi.yaml`.
2. Regenerate clients: `pnpm --filter @workspace/api-spec run codegen`.
3. Schema changes go in `lib/db/src/schema/*`, then `pnpm --filter @workspace/db run push`.
4. Implement the route in `artifacts/api-server/src/routes/*` and the UI in `artifacts/web/src/app/*`.
5. Check: `pnpm run typecheck`.

## Conventions

- **API handlers** are `async (req, res): Promise<void>` and throw `HttpError` for expected failures; the error middleware formats them.
- **Validate input** with the generated Zod schemas (`parseBody(Schema, req)`).
- **Return shapes** come from `services/serializers.ts` so every route returns identical objects.
- **No key, no crash**: anything needing an external key must catch `KeyMissingError` and degrade, with `keyMissing` in the response.
- **AI writes need approval**: new tools that change data must set `requiresApproval: true` in `ai/tools.ts`.
- **Trace every AI call**: create a `Trace`, wrap steps with `trace.step(...)`, call `trace.finish(...)`.
- **Slow work goes to the worker**: `enqueue(type, payload, ref)` and register a handler in `worker/handlers.ts`.
- **UI**: light theme, minimal, no emojis. Use the shared kits in `components/patient/kit.tsx` and `components/org/kit.tsx`.

## Adding an agent

1. Build a LangGraph `StateGraph` under `ai/agents/`. Node names must differ from state keys.
2. Every LLM call goes through `chat`/`chatJson` in `ai/groq.ts` so model fallback and tracing work.
3. Provide a rules-based fallback for when `GROQ_API_KEY` is not set.
4. Add golden cases to `ai/evals.ts` if the agent makes safety-relevant decisions.
