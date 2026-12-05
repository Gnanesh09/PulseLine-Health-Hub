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

type PoolOptions = { purpose: string; signal?: AbortSignal; timeoutMs?: number };
type Usage = { prompt_tokens?: number; completion_tokens?: number };

/** The error a caller sees when it aborted the request itself (barge-in): no model is blamed. */
export class GroqAbortedError extends Error {
  constructor() {
    super("aborted");
  }
}

/**
 * Tries each model in order. 429 / errors put a model on cooldown and move on;
 * a 401 stops at once. The caller's own abort is passed through untouched.
 */
async function runOnPool<T>(
  trace: Trace,
  ordered: string[],
  opts: PoolOptions,
  buildBody: (model: string) => Record<string, unknown>,
  parse: (data: unknown) => { value: T; usage?: Usage },
): Promise<{ value: T; model: string }> {
  let lastErr = "No models available";
  for (const model of ordered) {
    if (opts.signal?.aborted) throw new GroqAbortedError();
    const t0 = Date.now();
    try {
      const timeout = AbortSignal.timeout(opts.timeoutMs ?? 45_000);
      const res = await fetch(GROQ_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.groqApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(buildBody(model)),
        signal: opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout,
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
        // 5xx = transient. Other 4xx = this model rejected the request shape
        // (tool-call format errors are per-request, so those only cool down briefly).
        const toolFormat = res.status === 400 && /tool|function/i.test(text);
        const wait = res.status === 404 ? 6 * 60 * 60_000 : res.status >= 500 || toolFormat ? 30_000 : 10 * 60_000;
        if (!toolFormat) cooldown(model, wait, res.status === 404 ? "not available on this Groq key" : `${res.status}`);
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

      const { value, usage } = parse(await res.json());
      const inTok = usage?.prompt_tokens ?? 0;
      const outTok = usage?.completion_tokens ?? 0;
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
      return { value, model };
    } catch (err) {
      if (opts.signal?.aborted) throw new GroqAbortedError();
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

/** Models on cooldown go to the back of the line (still tried as a last resort). */
function readyFirst(pool: string[]): string[] {
  const now = Date.now();
  return [...pool.filter((m) => getModelState(m).cooldownUntil <= now), ...pool.filter((m) => getModelState(m).cooldownUntil > now)];
}

function modelTuning(model: string): Record<string, unknown> {
  if (model.startsWith("qwen/")) return { reasoning_format: "hidden" };
  if (model.startsWith("openai/gpt-oss")) return { reasoning_effort: "low" };
  return {};
}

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

  const { value, model } = await runOnPool(
    trace,
    readyFirst(pool),
    { purpose: opts.purpose },
    (m) => ({
      model: m,
      messages,
      temperature: opts.temperature ?? 0.2,
      max_completion_tokens: opts.maxTokens ?? 1200,
      ...(opts.json ? { response_format: { type: "json_object" } } : {}),
      ...modelTuning(m),
    }),
    (data) => {
      const d = data as { choices: { message: { content: string | null } }[]; usage?: Usage };
      const raw = d.choices?.[0]?.message?.content ?? "";
      return { value: raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim(), usage: d.usage };
    },
  );
  return { content: value, model };
}

/** OpenAI-format messages for tool-calling conversations (assistant tool_calls + tool results). */
export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type ToolChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type FunctionTool = { type: "function"; function: { name: string; description: string; parameters: unknown } };

/**
 * One tool-calling completion over an explicit model list (best first), with
 * the same cooldown / fallback rules as chat(). Used by the live voice call.
 */
export async function chatWithTools(
  trace: Trace,
  messages: ToolChatMessage[],
  tools: FunctionTool[],
  opts: {
    purpose: string;
    models: string[];
    temperature?: number;
    maxTokens?: number;
    signal?: AbortSignal;
    /** If every model is briefly rate limited (free-tier tokens per minute), wait up to this long and try once more. */
    waitOnRateLimitMs?: number;
  },
): Promise<{ content: string; toolCalls: ToolCall[]; model: string }> {
  if (!env.groqApiKey) {
    trace.keyMissing.add("GROQ_API_KEY");
    trace.degraded = true;
    throw new KeyMissingError("GROQ_API_KEY");
  }
  if (!opts.models.length) {
    trace.degraded = true;
    throw new Error("No Groq chat model is available on this key");
  }
  const attempt = () => runOnPool(
    trace,
    readyFirst(opts.models),
    { purpose: opts.purpose, signal: opts.signal, timeoutMs: 20_000 },
    (m) => ({
      model: m,
      messages,
      tools,
      tool_choice: "auto",
      temperature: opts.temperature ?? 0.4,
      max_completion_tokens: opts.maxTokens ?? 700,
      ...modelTuning(m),
    }),
    (data) => {
      const d = data as { choices: { message: { content: string | null; tool_calls?: ToolCall[] } }[]; usage?: Usage };
      const msg = d.choices?.[0]?.message;
      const content = (msg?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      return { value: { content, toolCalls: msg?.tool_calls ?? [] }, usage: d.usage };
    },
  );
  try {
    const { value, model } = await attempt();
    return { ...value, model };
  } catch (err) {
    const wait = Math.min(...opts.models.map((m) => getModelState(m).cooldownUntil)) - Date.now();
    const allRateLimited = opts.models.every((m) => getModelState(m).lastError === "rate limited");
    if (err instanceof GroqAbortedError || !opts.waitOnRateLimitMs || !allRateLimited || wait > opts.waitOnRateLimitMs) throw err;
    await abortableSleep(Math.max(wait, 0) + 100, opts.signal);
    trace.degraded = false;
    const { value, model } = await attempt();
    return { ...value, model };
  }
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new GroqAbortedError());
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new GroqAbortedError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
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
