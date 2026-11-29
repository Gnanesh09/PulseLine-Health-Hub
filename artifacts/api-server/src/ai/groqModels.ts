import { env } from "../config/env";
import { logger } from "../lib/logger";

/**
 * Live view of the models this Groq key can actually use.
 *
 * Groq retires and adds models often, and free-tier accounts don't see every
 * model. Instead of trusting a hard-coded list, PulseLine reads Groq's
 * `/models` endpoint (cached for 10 minutes) and:
 *  - skips pool entries the account can't use, and
 *  - appends any other usable chat model as a last-resort fallback,
 * so a rate limit on one model always has somewhere else to go.
 */
const MODELS_URL = "https://api.groq.com/openai/v1/models";
const TTL_MS = 10 * 60_000;
const FAILURE_TTL_MS = 60_000;

/** Non-chat models (speech, TTS, safety classifiers) and tiny-context models are never used for chat. */
const NON_CHAT = /whisper|orpheus|playai|tts|prompt-guard|safeguard|guard/i;
const MIN_CONTEXT = 8_000;

export type GroqModel = { id: string; contextWindow: number };

let cache: { models: GroqModel[] | null; at: number; ttl: number } | null = null;
let inflight: Promise<GroqModel[] | null> | null = null;

async function fetchModels(): Promise<GroqModel[] | null> {
  try {
    const res = await fetch(MODELS_URL, {
      headers: { Authorization: `Bearer ${env.groqApiKey}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, "Could not list Groq models; using the configured pool as-is");
      return null;
    }
    const body = (await res.json()) as { data?: { id: string; active?: boolean; context_window?: number }[] };
    return (body.data ?? [])
      .filter((m) => m.active !== false)
      .map((m) => ({ id: m.id, contextWindow: m.context_window ?? 0 }));
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "Groq model listing failed");
    return null;
  }
}

/** All active models on the account, or null if the list couldn't be fetched (callers then skip filtering). */
export async function listGroqModels(): Promise<GroqModel[] | null> {
  if (!env.groqApiKey) return null;
  if (cache && Date.now() - cache.at < cache.ttl) return cache.models;
  inflight ??= fetchModels().then((models) => {
    cache = { models, at: Date.now(), ttl: models ? TTL_MS : FAILURE_TTL_MS };
    inflight = null;
    return models;
  });
  return inflight;
}

/** Active models usable for chat completions. */
export function chatCapable(models: GroqModel[]): string[] {
  return models.filter((m) => !NON_CHAT.test(m.id) && m.contextWindow >= MIN_CONTEXT).map((m) => m.id);
}

/**
 * Turns the configured pool into the list to actually try: unavailable models
 * removed, then other usable chat models appended (when `extend` is set).
 */
export async function resolvePool(pool: string[], extend: boolean): Promise<string[]> {
  const models = await listGroqModels();
  if (!models) return pool;
  const usable = new Set(chatCapable(models));
  const kept = pool.filter((m) => usable.has(m));
  if (!extend) return kept;
  const extra = [...usable].filter((m) => !kept.includes(m)).sort((a, b) => fallbackRank(a) - fallbackRank(b));
  return [...kept, ...extra];
}

/** Bigger general models first among the auto-discovered extras. */
function fallbackRank(id: string): number {
  const m = id.match(/(\d+(?:\.\d+)?)b/i);
  return m ? -Number(m[1]) : 0;
}

/** True when the model is on the account (or when availability is unknown). */
export async function isAvailable(id: string): Promise<boolean> {
  const models = await listGroqModels();
  return !models || models.some((m) => m.id === id);
}
