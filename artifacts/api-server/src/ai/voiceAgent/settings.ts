import { db, messagesTable, type UserRow } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { env } from "../../config/env";
import { loadPatient, patientContextText } from "../../services/patient";
import { getSettings } from "../../services/settings";
import { getModelState, type FunctionTool, type ToolChatMessage } from "../groq";
import { languageFromProfile, type ReplyLanguage } from "../language";
import { resolvePool } from "../groqModels";
import { TOOLS, type ToolDef } from "../tools";

/**
 * Everything the live call needs before the first word: the system prompt,
 * the tool list (OpenAI function format for Groq), recent history when a
 * conversation is continued, the greeting, and the Groq models to think with.
 *
 * listen: ElevenLabs Scribe v2 Realtime (VAD ends a turn)
 * think:  Groq tool-calling over the live model pool (fastest first)
 * speak:  ElevenLabs Flash v2.5, multilingual, streamed as PCM
 */
/** gpt-oss-20b is the fastest tool-calling model on our pool; 120b is the next bucket. */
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
  },
  {
    name: "decline_action",
    description: "The patient said no to an action card that is waiting for approval. Cancels it.",
    parameters: {
      type: "object",
      properties: { actionId: { type: "integer" } },
      required: ["actionId"],
    },
  },
];

/** Patient tools offered on a call. Doctor tools never are. */
export function callTools(): ToolDef[] {
  return TOOLS.filter((t) => t.audience === "patient");
}

/** Tools for the call in the OpenAI function format Groq expects. */
export function functionTools(): FunctionTool[] {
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
    return { name: t.name, description, parameters };
  });
  return [...defs, ...CALL_ONLY_FUNCTIONS].map((f) => ({ type: "function" as const, function: f }));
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

function systemPrompt(name: string, context: string) {
  const now = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" });
  return [
    `You are PulseLine, a warm and careful triage nurse on a live voice call with ${name}, a patient in India. Their health record is below.`,
    "",
    "HOW TO SPEAK",
    "- This is a phone call. Reply in 1 to 3 short spoken sentences. No lists, markdown, emoji, IDs, URLs or long numbers read aloud.",
    "- Mirror the patient's language on every turn: English, Hindi or Hinglish. A LANGUAGE note before each turn tells you which one they just used.",
    "- Ask ONE question at a time, then stop and listen.",
    "",
    "HOW TO CARE",
    "- For a symptom, gather in turns: what it is, where, since when, how bad (0 to 10), what makes it better or worse, and related symptoms. Connect it to their conditions, medicines and allergies.",
    "- Never diagnose definitively and never change prescribed doses. Say what it could be and what to do next, and suggest a doctor when appropriate.",
    "- Emergencies (chest pain, trouble breathing, stroke signs, fainting, heavy bleeding, seizure, poisoning, severe allergic reaction, thoughts of self-harm): tell them to call 108 for an ambulance or 112 right now. Ask ONE short question like 'Shall I alert the nearest hospitals now?' and, on yes, call raise_emergency with patientConfirmed true. If a SAFETY RULE note says a rule fired, call raise_emergency immediately without asking.",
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

async function priorHistory(conversationId: number | null): Promise<ToolChatMessage[]> {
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
    .map((m) => ({ role: m.role === "user" ? ("user" as const) : ("assistant" as const), content: m.content.slice(0, 1200) }));
}

function greeting(firstName: string, lang: ReplyLanguage, again: boolean): string {
  if (lang === "hi" || lang === "hinglish") {
    return again
      ? `नमस्ते ${firstName}, PulseLine फिर से। आज किस बारे में बात करनी है?`
      : `नमस्ते ${firstName}, मैं PulseLine हूँ। आज आप कैसा महसूस कर रहे हैं?`;
  }
  return again ? `Hi ${firstName}, PulseLine here again. What would you like to talk about?` : `Hi ${firstName}, this is PulseLine. How are you feeling today?`;
}

export type CallContext = {
  systemPrompt: string;
  history: ToolChatMessage[];
  greeting: string;
  /** Starting language until the patient's own words say otherwise. */
  language: ReplyLanguage;
  models: string[];
};

export async function buildCallContext(user: UserRow, opts: { conversationId: number | null }): Promise<CallContext> {
  const [{ profile }, context, history, models] = await Promise.all([
    loadPatient(user.id),
    patientContextText(user.id),
    priorHistory(opts.conversationId),
    pickGroqVoiceModels(),
  ]);
  const firstName = user.name.split(/\s+/)[0] || user.name;
  const language = languageFromProfile(profile?.language);
  return {
    systemPrompt: systemPrompt(user.name, context),
    history,
    greeting: greeting(firstName, language, history.length > 0),
    language,
    models,
  };
}
