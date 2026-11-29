import { db, systemSettingsTable } from "@workspace/db";
import { env } from "../config/env";
import { DEFAULT_MODEL_POOL } from "../ai/models";

export type AppMode = "test" | "production";

export type PlatformSettings = {
  mode: AppMode;
  modelPool: string[];
  primaryModel: string;
  triageGuardrails: boolean;
  autoApproveLowRiskActions: boolean;
  nudgeResurfaceHours: number;
  updatedAt: string | null;
};

const DEFAULTS: Omit<PlatformSettings, "updatedAt"> = {
  mode: env.defaultMode,
  modelPool: DEFAULT_MODEL_POOL,
  primaryModel: DEFAULT_MODEL_POOL[0]!,
  triageGuardrails: true,
  autoApproveLowRiskActions: false,
  nudgeResurfaceHours: 4,
};

let cache: { value: PlatformSettings; at: number } | null = null;
const TTL_MS = 3000;

/** Platform settings, read from the DB with a short in-memory cache. */
export async function getSettings(): Promise<PlatformSettings> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const rows = await db.select().from(systemSettingsTable);
  const map = new Map(rows.map((r) => [r.key, r]));
  const read = <K extends keyof typeof DEFAULTS>(k: K): (typeof DEFAULTS)[K] =>
    map.has(k) ? (map.get(k)!.value as (typeof DEFAULTS)[K]) : DEFAULTS[k];
  const latest = rows.reduce<Date | null>((acc, r) => (!acc || r.updatedAt > acc ? r.updatedAt : acc), null);
  const value: PlatformSettings = {
    mode: read("mode") === "production" ? "production" : "test",
    modelPool: read("modelPool"),
    primaryModel: read("primaryModel"),
    triageGuardrails: read("triageGuardrails"),
    autoApproveLowRiskActions: read("autoApproveLowRiskActions"),
    nudgeResurfaceHours: read("nudgeResurfaceHours"),
    updatedAt: latest ? latest.toISOString() : null,
  };
  cache = { value, at: Date.now() };
  return value;
}

export async function updateSettings(patch: Partial<Omit<PlatformSettings, "updatedAt">>): Promise<PlatformSettings> {
  const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
  for (const [key, value] of entries) {
    await db
      .insert(systemSettingsTable)
      .values({ key, value, updatedAt: new Date() })
      .onConflictDoUpdate({ target: systemSettingsTable.key, set: { value, updatedAt: new Date() } });
  }
  cache = null;
  return getSettings();
}

export async function getMode(): Promise<AppMode> {
  return (await getSettings()).mode;
}
