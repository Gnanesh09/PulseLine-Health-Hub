import { env } from "../../config/env";
import { logger } from "../../lib/logger";

/**
 * Bolna REST client with a pool of up to three accounts (BOLNA_API_KEY_1..3).
 *
 * Every request names the account ("slot") it runs on, because agents and
 * calls belong to one account. Callers that can use any account (placing a
 * call) walk `usableSlots()` in order and move on when `BolnaError.rotate`
 * is true: rate limit, concurrency limit, low wallet, bad key, or a number
 * that is only verified on another trial account.
 */
export const BOLNA_BASE = "https://api.bolna.ai";

export type BolnaErrorKind = "rate_limited" | "concurrency" | "wallet" | "auth" | "not_verified" | "invalid" | "not_found" | "server" | "network";

export class BolnaError extends Error {
  constructor(
    public kind: BolnaErrorKind,
    message: string,
    public status: number,
    public retryAfterMs: number | null = null,
  ) {
    super(message);
  }
  /** True when another account might succeed. */
  get rotate(): boolean {
    return ["rate_limited", "concurrency", "wallet", "auth", "not_verified", "server", "network"].includes(this.kind);
  }
}

type SlotState = { cooldownUntil: number; lastError: string | null; lastErrorAt: number | null; lastOkAt: number | null };
const state = new Map<number, SlotState>();

export function slotState(slot: number): SlotState {
  let s = state.get(slot);
  if (!s) {
    s = { cooldownUntil: 0, lastError: null, lastErrorAt: null, lastOkAt: null };
    state.set(slot, s);
  }
  return s;
}

export function keyFor(slot: number): string | null {
  return env.bolnaKeys.find((k) => k.slot === slot)?.key ?? null;
}

/** Configured slots, ready ones first (in slot order), cooling-down ones last. */
export function usableSlots(): number[] {
  const now = Date.now();
  const slots = env.bolnaKeys.map((k) => k.slot);
  return [...slots.filter((s) => slotState(s).cooldownUntil <= now), ...slots.filter((s) => slotState(s).cooldownUntil > now)];
}

const COOLDOWN_MS: Partial<Record<BolnaErrorKind, number>> = {
  rate_limited: 60_000,
  concurrency: 20_000,
  wallet: 30 * 60_000,
  auth: 10 * 60_000,
  server: 15_000,
  network: 15_000,
};

function classify(status: number, text: string): BolnaErrorKind {
  const t = text.toLowerCase();
  if (t.includes("verified phone")) return "not_verified";
  if (status === 429 || t.includes("rate limit") || t.includes("too many")) return t.includes("concurren") ? "concurrency" : "rate_limited";
  if (t.includes("concurren")) return "concurrency";
  if (status === 402 || t.includes("balance") || t.includes("wallet") || t.includes("insufficient") || t.includes("credit")) return "wallet";
  if (status === 401 || status === 403) return "auth";
  if (status === 404) return "not_found";
  if (status >= 500) return "server";
  return "invalid";
}

function errorMessage(body: unknown, text: string): string {
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const m = b.message ?? b.detail ?? b.error;
    if (typeof m === "string") return m;
    if (m) return JSON.stringify(m).slice(0, 300);
  }
  return text.slice(0, 300) || "Bolna request failed";
}

export async function bolnaRequest<T = Record<string, unknown>>(
  slot: number,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const key = keyFor(slot);
  if (!key) throw new BolnaError("auth", `Bolna account ${slot} has no key`, 0);
  let res: Response;
  try {
    res = await fetch(`${BOLNA_BASE}${path}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    const e = new BolnaError("network", `Could not reach Bolna: ${err instanceof Error ? err.message : String(err)}`, 0);
    markError(slot, e);
    throw e;
  }
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    const msg = errorMessage(parsed, text);
    const kind = classify(res.status, msg);
    let retryAfterMs: number | null = null;
    const ra = (parsed as Record<string, unknown> | null)?.retry_after_seconds ?? res.headers.get("retry-after");
    if (ra != null && Number.isFinite(Number(ra))) retryAfterMs = Math.min(Math.max(Number(ra) * 1000, 5_000), 30 * 60_000);
    const e = new BolnaError(kind, msg, res.status, retryAfterMs);
    logger.warn({ slot, method, path, status: res.status, kind, msg }, "Bolna request failed");
    markError(slot, e);
    throw e;
  }
  const s = slotState(slot);
  s.lastOkAt = Date.now();
  return (parsed ?? {}) as T;
}

function markError(slot: number, e: BolnaError) {
  const s = slotState(slot);
  s.lastError = `${e.kind}: ${e.message}`.slice(0, 300);
  s.lastErrorAt = Date.now();
  const ms = e.retryAfterMs ?? COOLDOWN_MS[e.kind];
  if (ms) s.cooldownUntil = Date.now() + ms;
}

/** Downloads a recording with the account's key (Bolna recording links on api.bolna.ai need auth). */
export async function fetchRecording(slot: number | null, url: string): Promise<Response> {
  const u = new URL(url);
  const key = slot ? keyFor(slot) : null;
  const headers: Record<string, string> = {};
  if (key && u.hostname.endsWith("bolna.ai")) headers.Authorization = `Bearer ${key}`;
  return fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
}
