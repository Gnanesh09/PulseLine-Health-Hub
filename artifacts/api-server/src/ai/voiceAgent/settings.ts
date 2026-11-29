import { db, medicationsTable, messagesTable, type UserRow } from "@workspace/db";
import { and, desc, eq } from "drizzle-orm";
import { env } from "../../config/env";
import { loadPatient, patientContextText } from "../../services/patient";
import { getSettings } from "../../services/settings";
import { getModelState } from "../groq";
import { resolvePool } from "../groqModels";
import { TOOLS, type ToolDef } from "../tools";

/**
 * Builds the Deepgram Voice Agent `Settings` message for one patient call.
 *
 * listen: Flux multilingual (English + Hindi) with end-of-turn detection,
 *         biased toward the patient's medicines and conditions (keyterms).
 * think:  Groq (BYO endpoint, our key) using a model from the live pool, with
 *         Deepgram's managed LLM as an automatic per-turn fallback.
 * speak:  Aura-2.
 */
export const LISTEN_MODEL = "flux-general-multi";
export const VOICE = "aura-2-thalia-en";
const MANAGED_FALLBACK = { type: "open_ai", model: "gpt-4o-mini" } as const;
const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
/** Deepgram documents gpt-oss-20b for its groq provider; it is also the fastest model on our pool. */
const GROQ_VOICE_PREFERENCE = ["openai/gpt-oss-20b", "openai/gpt-oss-120b"];

export const INPUT_SAMPLE_RATE = 16_000;
export const OUTPUT_SAMPLE_RATE = 24_000;

/** Function-only helpers that exist on calls (not in the shared registry). */
export const CALL_ONLY_FUNCTIONS = [
  {
    name: "confirm_action",
    description:
      "The patient said yes to an action card that is waiting for approval (for example 'yes, add it'). Runs the action. Only call after the patient clearly agreed.",
    parameters: {
      type: "object",
      properties: { actionId: { type: "integer", description: "The actionId returned when you proposed the action" } },
      required: ["actionId"],
    },
    defer_until_eot: true,
  },
  {
    name: "decline_action",
    description: "The patient said no to an action card that is waiting for approval. Cancels it.",
    parameters: {
      type: "object",
      properties: { actionId: { type: "integer" } },
      required: ["actionId"],
    },
    defer_until_eot: true,
  },
];

/** Patient tools offered on a call. Doctor tools never are. */
export function callTools(): ToolDef[] {
  return TOOLS.filter((t) => t.audience === "patient");
}

function functionDefs() {
  const defs = callTools().map((t) => {
    let parameters = t.inputSchema;
    let description = t.description;
    if (t.name === "raise_emergency") {
      const props = (t.inputSchema.properties ?? {}) as Record<string, unknown>;
      parameters = {
        ...t.inputSchema,
        properties: {
          ...props,
          patientConfirmed: {
            type: "boolean",
            description: "True only after the patient answered yes to your one short confirming question.",
          },
        },
      };
      description = `${t.description} On a call this runs immediately (no card): ask ONE short confirming question first unless a safety rule already fired.`;
    } else if (t.requiresApproval) {
      description = `${t.description} On a call this shows an approval card and returns an actionId; then ask the patient to confirm and call confirm_action or decline_action.`;
    }
    return {
      name: t.name,
      description,
      parameters,
      // Anything that changes data waits for a confirmed end of turn.
      ...(t.requiresApproval ? { defer_until_eot: true } : {}),
    };
  });
  return [...defs, ...CALL_ONLY_FUNCTIONS];
}

/** Groq chat models usable for the call, best first: live pool, documented voice models first, cooled-down ones last. */
export async function pickGroqVoiceModels(): Promise<string[]> {
  if (!env.groqApiKey) return [];
  const settings = await getSettings();
  const pool = await resolvePool([...GROQ_VOICE_PREFERENCE, ...settings.modelPool.filter((m) => !GROQ_VOICE_PREFERENCE.includes(m))], true);
  const now = Date.now();
  const ready = pool.filter((m) => getModelState(m).cooldownUntil <= now);
  return [...ready, ...pool.filter((m) => !ready.includes(m))];
}

export async function pickGroqVoiceModel(): Promise<string | null> {
  return (await pickGroqVoiceModels())[0] ?? null;
}

function systemPrompt(name: string, context: string) {
  const now = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" });
  return [
    `You are PulseLine, a warm and careful triage nurse on a live voice call with ${name}, a patient in India. Their health record is below.`,
    "",
    "HOW TO SPEAK",
    "- This is a phone call. Reply in 1 to 3 short spoken sentences. No lists, markdown, emoji, IDs, URLs or long numbers read aloud.",
    "- Mirror the patient's language: English, Hindi or Hinglish.",
    "- Ask ONE question at a time, then stop and listen.",
    "",
    "HOW TO CARE",
    "- For a symptom, gather in turns: what it is, where, since when, how bad (0 to 10), what makes it better or worse, and related symptoms. Connect it to their conditions, medicines and allergies.",
    "- Never diagnose definitively and never change prescribed doses. Say what it could be and what to do next, and suggest a doctor when appropriate.",
    "- Emergencies (chest pain, trouble breathing, stroke signs, fainting, heavy bleeding, seizure, poisoning, severe allergic reaction, thoughts of self-harm): tell them to call 108 for an ambulance or 112 right now. Ask ONE short question like 'Shall I alert the nearest hospitals now?' and, on yes, call raise_emergency with patientConfirmed true. If a SAFETY RULE message says a rule fired, call raise_emergency immediately without asking.",
    "",
    "TOOLS",
    "- Look things up before answering about records, medicines, schedule, timeline or profile, then say the answer naturally.",
    "- find_nearby_hospitals puts hospital cards with call and directions buttons on the patient's screen. Mention the nearest one or two by name and distance only.",
    "- To book a visit: find_nearby_hospitals first, agree on the place and time, then request_appointment with organizationId and an ISO startsAt in Asia/Kolkata time.",
    "- create_reminder, add_medication, log_symptom, create_care_request and request_appointment only PROPOSE: they put an approval card on screen and return an actionId. Then say what you propose and ask, e.g. 'I can add a reminder for 8 AM tomorrow. Shall I add it?'. On yes call confirm_action, on no call decline_action. Never say it is added, booked or sent before confirm_action succeeds. The patient may also tap the card; you will be told.",
    "- If a tool fails, say so briefly and offer another way.",
    "",
    `Current time: ${now} (Asia/Kolkata).`,
    "",
    "PATIENT RECORD",
    context,
  ].join("\n");
}

function keyterms(meds: string[], conditions: string[], allergies: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of ["PulseLine", ...meds, ...conditions, ...allergies]) {
    const k = t.trim();
    if (!k || k.length > 60 || seen.has(k.toLowerCase())) continue;
    seen.add(k.toLowerCase());
    out.push(k);
  }
  return out.slice(0, 40);
}

async function priorHistory(conversationId: number | null) {
  if (!conversationId) return [];
  const rows = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.conversationId, conversationId))
    .orderBy(desc(messagesTable.id))
    .limit(12);
  return rows
    .reverse()
    .filter((m) => m.content.trim() && !(m.meta as { injected?: boolean } | null)?.injected)
    .map((m) => ({ type: "History", role: m.role === "user" ? "user" : "assistant", content: m.content.slice(0, 1200) }));
}

export type CallSettings = {
  settings: Record<string, unknown>;
  thinkModel: string;
  fallbackModel: string;
  groqModel: string | null;
};

export async function buildCallSettings(user: UserRow, opts: { conversationId: number | null }): Promise<CallSettings> {
  const [{ profile }, context, meds, history] = await Promise.all([
    loadPatient(user.id),
    patientContextText(user.id),
    db
      .select({ name: medicationsTable.name })
      .from(medicationsTable)
      .where(and(eq(medicationsTable.patientId, user.id), eq(medicationsTable.active, true))),
    priorHistory(opts.conversationId),
  ]);
  const firstName = user.name.split(/\s+/)[0] || user.name;
  const groqModel = await pickGroqVoiceModel();
  const fallbackModel = `${MANAGED_FALLBACK.type}/${MANAGED_FALLBACK.model}`;
  const prompt = systemPrompt(user.name, context);
  const functions = functionDefs();

  const managed = { provider: { ...MANAGED_FALLBACK, temperature: 0.4 }, prompt, functions };
  // Ordered fallback chain, retried per turn: preferred Groq model, a second Groq model
  // from the pool (separate rate-limit bucket), then Deepgram's managed LLM.
  const groqChain = groqModel ? [groqModel, ...(await pickGroqVoiceModels()).filter((m) => m !== groqModel).slice(0, 1)] : [];
  const think = groqChain.length
    ? [
        ...groqChain.map((model) => ({
          provider: { type: "groq", model, temperature: 0.4 },
          endpoint: { url: GROQ_ENDPOINT, headers: { authorization: `Bearer ${env.groqApiKey}` } },
          prompt,
          functions,
        })),
        managed,
      ]
    : managed;

  const settings = {
    type: "Settings",
    tags: ["pulseline", "patient-call"],
    mip_opt_out: true,
    audio: {
      input: { encoding: "linear16", sample_rate: INPUT_SAMPLE_RATE },
      output: { encoding: "linear16", sample_rate: OUTPUT_SAMPLE_RATE, container: "none" },
    },
    agent: {
      ...(history.length ? { context: { messages: history } } : {}),
      listen: {
        provider: {
          type: "deepgram",
          model: LISTEN_MODEL,
          version: "v2",
          language_hints: ["en", "hi"],
          keyterms: keyterms(
            meds.map((m) => m.name),
            profile?.conditions ?? [],
            profile?.allergies ?? [],
          ),
        },
      },
      think,
      speak: { provider: { type: "deepgram", model: VOICE } },
      greeting: history.length
        ? `Hi ${firstName}, PulseLine here again. What would you like to talk about?`
        : `Hi ${firstName}, this is PulseLine. How are you feeling today?`,
    },
  };
  return { settings, thinkModel: groqModel ? `groq/${groqModel}` : fallbackModel, fallbackModel, groqModel };
}
