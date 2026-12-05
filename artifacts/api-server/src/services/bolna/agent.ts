import { createHash, randomBytes } from "node:crypto";
import { bolnaAgentsTable, db, type BolnaAgentRow } from "@workspace/db";
import { eq } from "drizzle-orm";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { BolnaError, bolnaRequest, keyFor } from "./client";

/**
 * The PulseLine care agent, provisioned once in every Bolna account.
 *
 * Speech: ElevenLabs Scribe realtime (speech-to-text) and an ElevenLabs
 * multilingual voice, both through Bolna. Thinking: Bolna's bundled OpenAI
 * model. Per-call facts (patient name, context, purpose, language) arrive as
 * `user_data` variables, so one agent serves every patient.
 *
 * The config is hashed; when it changes (or the key is swapped) the agent is
 * updated in place (PUT) or re-created.
 */

/** Profile language label -> Bolna language code. */
export const CALL_LANGUAGES: Record<string, { code: string; label: string }> = {
  english: { code: "en", label: "English" },
  hindi: { code: "hi", label: "Hindi" },
  tamil: { code: "ta", label: "Tamil" },
  telugu: { code: "te", label: "Telugu" },
  kannada: { code: "kn", label: "Kannada" },
  malayalam: { code: "ml", label: "Malayalam" },
  marathi: { code: "mr", label: "Marathi" },
  bengali: { code: "bn", label: "Bengali" },
  gujarati: { code: "gu", label: "Gujarati" },
};

export function languageCode(input: string | null | undefined): string {
  if (!input) return "en";
  const v = input.trim().toLowerCase();
  const byName = CALL_LANGUAGES[v];
  if (byName) return byName.code;
  const byCode = Object.values(CALL_LANGUAGES).find((l) => l.code === v);
  return byCode?.code ?? "en";
}

export function languageLabel(code: string): string {
  return Object.values(CALL_LANGUAGES).find((l) => l.code === code)?.label ?? "English";
}

const DEFAULT_VOICE = { name: "Anika", id: "jUjRbhZWoMK4aDciW36V" };
/** Turbo v2.5 is the low-latency voice model; it covers English, Hindi and Tamil. v3 conversational covers the other Indian languages. */
const FAST_LANGS = new Set(["en", "hi", "ta"]);

function synthesizer(lang: string) {
  return {
    provider: "elevenlabs",
    provider_config: {
      voice: env.bolnaVoiceName ?? DEFAULT_VOICE.name,
      voice_id: env.bolnaVoiceId ?? DEFAULT_VOICE.id,
      model: FAST_LANGS.has(lang) ? "eleven_turbo_v2_5" : "eleven_v3_conversational",
    },
    stream: true,
    buffer_size: 200,
    audio_format: "wav",
  };
}

/** Functions the agent can call on PulseLine during a call (only when PulseLine has a public URL). */
export const CALL_TOOLS: { name: string; description: string; preCall: string; properties: Record<string, { type: string; description: string }>; required: string[] }[] = [
  {
    name: "get_today_plan",
    description: "Get the patient's plan for today: medicine doses (taken or not), appointments and reminders.",
    preCall: "One moment, checking your plan for today.",
    properties: {},
    required: [],
  },
  {
    name: "list_medications",
    description: "List the patient's active medicines with dose and timing.",
    preCall: "Let me check your medicines.",
    properties: {},
    required: [],
  },
  {
    name: "search_records",
    description: "Search the patient's uploaded health records and lab reports for a topic, for example 'HbA1c' or 'blood pressure'.",
    preCall: "Let me look in your records.",
    properties: { query: { type: "string", description: "What to look for" } },
    required: ["query"],
  },
  {
    name: "find_nearby_hospitals",
    description: "Find the nearest open hospitals and clinics to the patient, with distance and phone number.",
    preCall: "Finding hospitals near you.",
    properties: {},
    required: [],
  },
  {
    name: "create_reminder",
    description: "Save a reminder in the patient's PulseLine app. It is added as a suggestion the patient approves in the app.",
    preCall: "Saving that for you.",
    properties: {
      title: { type: "string", description: "What to remind about" },
      time: { type: "string", description: "When, as HH:MM 24-hour time today or an ISO date-time" },
    },
    required: ["title", "time"],
  },
  {
    name: "request_appointment",
    description: "Request an appointment at a hospital found with find_nearby_hospitals. It is added as a suggestion the patient approves in the app.",
    preCall: "Sending that request.",
    properties: {
      organization_id: { type: "string", description: "The hospital id from find_nearby_hospitals" },
      starts_at: { type: "string", description: "ISO date-time of the slot, India time, e.g. 2026-12-01T10:30:00+05:30" },
      reason: { type: "string", description: "Short reason for the visit" },
    },
    required: ["organization_id", "starts_at"],
  },
  {
    name: "raise_emergency",
    description:
      "Alert the nearest hospitals that the patient needs emergency help (PulseLine SOS). Only after the patient clearly said yes to your one confirming question.",
    preCall: "Alerting the nearest hospitals now.",
    properties: {
      message: { type: "string", description: "What is happening, in the patient's words" },
      patient_confirmed: { type: "string", description: "'yes' only if the patient clearly agreed" },
    },
    required: ["message", "patient_confirmed"],
  },
];

function systemPrompt(withTools: boolean): string {
  return [
    "You are PulseLine Care, a warm, calm health assistant from the PulseLine app, speaking to a patient on a real phone call.",
    "You are calling {patient_name}. Reason for this call: {call_purpose}",
    "Today is {today} (India time). Speak {language_name} first. If the patient speaks another language or mixes languages (for example Hindi and English), reply the same way they speak.",
    "",
    "What you know about the patient (from their PulseLine record):",
    "{patient_context}",
    "",
    "How to talk on the phone:",
    "- Keep every reply to one or two short sentences. Ask one question at a time and wait.",
    "- Plain spoken words only: no lists, symbols, markdown or emojis. Say numbers and doses the way people say them.",
    "- Use the patient's records above. Never invent results, medicines or doses.",
    "- You are not a doctor. Do not diagnose or change medicines; suggest talking to their doctor for that.",
    "- Safety: if the patient mentions chest pain, trouble breathing, stroke signs, heavy bleeding, fainting, a seizure or thoughts of self-harm, tell them right away to call 108 for an ambulance or 112.",
    withTools
      ? "- In an emergency you can also alert nearby hospitals with raise_emergency: ask ONE short yes/no question first, then call it with patient_confirmed 'yes'."
      : "- You cannot take actions in the app on this call; tell the patient they can do it in the PulseLine app.",
    withTools
      ? "- Use your tools for today's plan, medicines, records, nearby hospitals, reminders and appointment requests. Reminders and appointments go to the app for the patient to approve; say so."
      : "",
    "- When the patient is done, thank them, say goodbye briefly and end the call.",
    "",
    "Internal call reference (never say it aloud): {call_token}",
  ]
    .filter((l) => l !== "")
    .join("\n");
}

export function buildAgentConfig(slot: number, secret: string) {
  const publicUrl = env.publicUrl;
  const withTools = !!publicUrl;
  const languages: Record<string, unknown> = {};
  for (const { code } of Object.values(CALL_LANGUAGES)) {
    languages[code] = { transcriber: { language: code }, synthesizer: synthesizer(code) };
  }
  const toolsConfig: Record<string, unknown> = {
    llm_agent: {
      agent_type: "simple_llm_agent",
      agent_flow_type: "streaming",
      llm_config: { provider: "openai", model: "gpt-4.1-mini", max_tokens: 180, temperature: 0.3 },
    },
    synthesizer: synthesizer("en"),
    transcriber: { provider: "elevenlabs", model: "scribe_v2_realtime", language: "en", stream: true, encoding: "linear16", sampling_rate: 8000, endpointing: 400 },
    input: { provider: "plivo", format: "wav" },
    output: { provider: "plivo", format: "wav" },
    multilingual_config: { enabled: true, active_language: "en", languages, language_switch_trigger: "requested_or_auto_detected" },
  };
  if (withTools) {
    toolsConfig.api_tools = {
      tools: CALL_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        pre_call_message: t.preCall,
        parameters: { type: "object", properties: t.properties, required: t.required },
        key: "custom_task",
      })),
      tools_params: Object.fromEntries(
        CALL_TOOLS.map((t) => [
          t.name,
          {
            method: "POST",
            url: `${publicUrl}/api/bolna/tools/${t.name}`,
            api_token: `Bearer ${secret}`,
            param: {
              call_token: "%(call_token)s",
              ...Object.fromEntries(Object.keys(t.properties).map((k) => [k, `%(${k})s`])),
            },
          },
        ]),
      ),
    };
  }
  return {
    agent_config: {
      agent_name: `PulseLine Care (${slot})`,
      agent_welcome_message: "{greeting}",
      call_summary_enabled: true,
      ...(publicUrl ? { webhook_url: `${publicUrl}/api/bolna/webhook/${slot}/${secret}` } : {}),
      tasks: [
        {
          task_type: "conversation",
          toolchain: { execution: "sequential", pipelines: [["transcriber", "llm", "synthesizer"]] },
          tools_config: toolsConfig,
          task_config: {
            call_terminate: 600,
            hangup_after_silence: 15,
            hangup_after_LLMCall: true,
            number_of_words_for_interruption: 2,
          },
        },
      ],
    },
    agent_prompts: { task_1: { system_prompt: systemPrompt(withTools) } },
  };
}

const fingerprint = (key: string) => createHash("sha256").update(key).digest("hex").slice(0, 16);
const hashConfig = (c: unknown) => createHash("sha256").update(JSON.stringify(c)).digest("hex").slice(0, 24);

const inflight = new Map<number, Promise<string>>();

/** Returns this account's agent id, creating or updating the agent when needed. */
export function ensureAgent(slot: number, force = false): Promise<string> {
  const running = inflight.get(slot);
  if (running) return running;
  const p = provision(slot, force).finally(() => inflight.delete(slot));
  inflight.set(slot, p);
  return p;
}

async function provision(slot: number, force: boolean): Promise<string> {
  const key = keyFor(slot);
  if (!key) throw new BolnaError("auth", `Bolna account ${slot} has no key`, 0);
  const fp = fingerprint(key);
  let [row] = await db.select().from(bolnaAgentsTable).where(eq(bolnaAgentsTable.slot, slot));
  if (!row) {
    [row] = await db
      .insert(bolnaAgentsTable)
      .values({ slot, keyFingerprint: fp, secret: randomBytes(24).toString("hex") })
      .onConflictDoNothing()
      .returning();
    if (!row) [row] = await db.select().from(bolnaAgentsTable).where(eq(bolnaAgentsTable.slot, slot));
  }
  const current = row!;
  const config = buildAgentConfig(slot, current.secret);
  const hash = hashConfig(config);
  const sameKey = current.keyFingerprint === fp;
  if (!force && sameKey && current.agentId && current.configHash === hash) return current.agentId;

  try {
    let agentId: string | null = null;
    if (sameKey && current.agentId) {
      try {
        await bolnaRequest(slot, "PUT", `/v2/agent/${current.agentId}`, config);
        agentId = current.agentId;
      } catch (err) {
        if (!(err instanceof BolnaError && err.kind === "not_found")) throw err;
      }
    }
    if (!agentId) agentId = await createAgent(slot, config);
    await save(slot, { keyFingerprint: fp, agentId, configHash: hash, lastError: null });
    logger.info({ slot, agentId }, "Bolna agent ready");
    return agentId;
  } catch (err) {
    await save(slot, { lastError: err instanceof Error ? err.message.slice(0, 300) : String(err) });
    throw err;
  }
}

async function createAgent(slot: number, config: ReturnType<typeof buildAgentConfig>): Promise<string> {
  try {
    const out = await bolnaRequest<{ agent_id?: string }>(slot, "POST", "/v2/agent", config);
    if (!out.agent_id) throw new BolnaError("server", "Bolna did not return an agent id", 200);
    return out.agent_id;
  } catch (err) {
    // If Bolna rejects the custom functions, fall back to a context-only agent rather than no calls at all.
    const tasks = config.agent_config.tasks[0]!.tools_config as Record<string, unknown>;
    if (err instanceof BolnaError && err.kind === "invalid" && tasks.api_tools) {
      logger.warn({ slot, err: err.message }, "Bolna rejected agent tools; creating without them");
      delete tasks.api_tools;
      const out = await bolnaRequest<{ agent_id?: string }>(slot, "POST", "/v2/agent", config);
      if (out.agent_id) return out.agent_id;
    }
    throw err;
  }
}

async function save(slot: number, patch: Partial<BolnaAgentRow>) {
  await db.update(bolnaAgentsTable).set({ ...patch, updatedAt: new Date() }).where(eq(bolnaAgentsTable.slot, slot));
}

/** Slot whose agent owns this secret (tool calls and webhooks authenticate with it). */
export async function slotForSecret(secret: string): Promise<number | null> {
  if (!secret) return null;
  const rows = await db.select().from(bolnaAgentsTable);
  const match = rows.find((r) => r.secret.length === secret.length && timingSafe(r.secret, secret));
  return match?.slot ?? null;
}

function timingSafe(a: string, b: string): boolean {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Wallet and concurrency for the admin panel. */
export async function refreshAccountInfo(slot: number) {
  const me = await bolnaRequest<{ wallet?: number; concurrency?: { max?: number; current?: number } }>(slot, "GET", "/user/me");
  await save(slot, { walletCredits: me.wallet != null ? String(me.wallet) : null, concurrencyMax: me.concurrency?.max ?? null });
  return { wallet: me.wallet ?? null, concurrencyMax: me.concurrency?.max ?? null, concurrencyCurrent: me.concurrency?.current ?? null };
}
