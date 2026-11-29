import { env } from "../config/env";
import { logger } from "../lib/logger";
import { getSettings } from "../services/settings";
import { resolvePool } from "./groqModels";
import { costFor, VISION_POOL } from "./models";
import type { Trace } from "./tracer";

/**
 * Groq LLM gateway with automatic model fallback.
 *
 * The platform keeps an ordered pool of Groq models (editable from the admin
 * console). Each call tries the pool in order; when a model answers 429
 * (rate limit) or fails, it is put on cooldown — honouring Groq's
 * `retry-after` header — and the next model is tried. That keeps PulseLine
 * running on Groq's free tier: when one model's quota runs out, traffic
 * shifts to the next available model automatically.
 */
export class KeyMissingError extends Error {
  constructor(public envVar: string) {
    super(`${envVar} is not set`);
  }
}

export type ChatContent =
  | string
  | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;

export type ChatMessage = { role: "system" | "user" | "assistant"; content: ChatContent };

export type ChatOptions = {
  purpose: string;
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
  vision?: boolean;
  /** Prefer cheaper/faster models first (classification, judging). */
  fast?: boolean;
};

type ModelState = { cooldownUntil: number; lastError: string | null };
const modelState = new Map<string, ModelState>();

export function getModelState(id: string): ModelState {
  return modelState.get(id) ?? { cooldownUntil: 0, lastError: null };
}

function cooldown(id: string, ms: number, error: string) {
  modelState.set(id, { cooldownUntil: Date.now() + ms, lastError: error });
}

function parseRetryAfter(h: string | null): number {
  if (!h) return 60_000;
  const s = Number(h);
  if (Number.isFinite(s)) return Math.min(Math.max(s * 1000, 5_000), 15 * 60_000);
  return 60_000;
}

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

export async function chat(
  trace: Trace,
  messages: ChatMessage[],
  opts: ChatOptions,
): Promise<{ content: string; model: string }> {
  if (!env.groqApiKey) {
    trace.keyMissing.add("GROQ_API_KEY");
    trace.degraded = true;
    throw new KeyMissingError("GROQ_API_KEY");
  }

  const settings = await getSettings();
  let pool = opts.vision ? VISION_POOL : [...settings.modelPool];
  if (!opts.vision && settings.primaryModel && pool.includes(settings.primaryModel)) {
    pool = [settings.primaryModel, ...pool.filter((m) => m !== settings.primaryModel)];
  }
  if (opts.fast && !opts.vision) {
    const fastFirst = ["llama-3.1-8b-instant", "openai/gpt-oss-20b"].filter((m) => pool.includes(m));
    pool = [...fastFirst, ...pool.filter((m) => !fastFirst.includes(m))];
  }
  // Follow Groq's live model list: drop models this key can't use and, for
  // text, append any other available chat model as a last resort.
  pool = await resolvePool(pool, !opts.vision);
  if (!pool.length) {
    trace.degraded = true;
    throw new Error(
      opts.vision ? "No Groq model that can read images is available on this key" : "No Groq chat model is available on this key",
    );
  }

  // Models on cooldown go to the back of the line (still tried as a last resort).
  const now = Date.now();
  const ordered = [
    ...pool.filter((m) => getModelState(m).cooldownUntil <= now),
    ...pool.filter((m) => getModelState(m).cooldownUntil > now),
  ];

  let lastErr = "No models available";
  for (const model of ordered) {
    const t0 = Date.now();
    try {
      const body: Record<string, unknown> = {
        model,
        messages,
        temperature: opts.temperature ?? 0.2,
        max_completion_tokens: opts.maxTokens ?? 1200,
      };
      if (opts.json) body.response_format = { type: "json_object" };
      if (model.startsWith("qwen/")) body.reasoning_format = "hidden";
      if (model.startsWith("openai/gpt-oss")) body.reasoning_effort = "low";

      const res = await fetch(GROQ_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.groqApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45_000),
      });

      if (res.status === 429) {
        const wait = parseRetryAfter(res.headers.get("retry-after"));
        const text = await res.text();
        cooldown(model, wait, "rate limited");
        trace.recordLlmCall({
          model,
          purpose: opts.purpose,
          status: "rate_limited",
          inputTokens: 0,
          outputTokens: 0,
          costUsd: 0,
          latencyMs: Date.now() - t0,
          error: text.slice(0, 300),
        });
        lastErr = `${model} rate limited`;
        continue;
      }
      if (!res.ok) {
        const text = await res.text();
        if (res.status === 401) {
          throw new Error("GROQ_API_KEY was rejected by Groq (401)");
        }
        // 404 = model retired or not on this account: park it for hours.
        // 5xx = transient. Other 4xx = this model rejected the request shape.
        const wait = res.status === 404 ? 6 * 60 * 60_000 : res.status >= 500 ? 30_000 : 10 * 60_000;
        cooldown(model, wait, res.status === 404 ? "not available on this Groq key" : `${res.status}`);
        trace.recordLlmCall({
          model,
          purpose: opts.purpose,
          status: "error",
          inputTokens: 0,
          outputTokens: 0,
          costUsd: 0,
          latencyMs: Date.now() - t0,
          error: `${res.status}: ${text.slice(0, 300)}`,
        });
        lastErr = `${model}: ${res.status}`;
        continue;
      }

      const data = (await res.json()) as {
        choices: { message: { content: string | null } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const raw = data.choices?.[0]?.message?.content ?? "";
      const content = raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      const inTok = data.usage?.prompt_tokens ?? 0;
      const outTok = data.usage?.completion_tokens ?? 0;
      trace.recordLlmCall({
        model,
        purpose: opts.purpose,
        status: "ok",
        inputTokens: inTok,
        outputTokens: outTok,
        costUsd: costFor(model, inTok, outTok),
        latencyMs: Date.now() - t0,
      });
      modelState.set(model, { cooldownUntil: 0, lastError: null });
      return { content, model };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("401")) throw err;
      cooldown(model, 20_000, msg);
      trace.recordLlmCall({
        model,
        purpose: opts.purpose,
        status: "error",
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        latencyMs: Date.now() - t0,
        error: msg.slice(0, 300),
      });
      lastErr = msg;
      logger.warn({ model, err: msg }, "Groq call failed; falling back");
    }
  }
  trace.degraded = true;
  throw new Error(`All Groq models failed: ${lastErr}`);
}

/** Chat expecting a JSON object back; tolerant of fenced or chatty output. */
export async function chatJson<T>(
  trace: Trace,
  messages: ChatMessage[],
  opts: ChatOptions,
): Promise<{ data: T; model: string }> {
  const { content, model } = await chat(trace, messages, { ...opts, json: true });
  return { data: parseJsonLoose<T>(content), model };
}

export function parseJsonLoose<T>(text: string): T {
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1)) as T;
    throw new Error("Model did not return valid JSON");
  }
}
