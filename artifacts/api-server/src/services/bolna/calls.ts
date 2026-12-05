import { createHash, randomBytes } from "node:crypto";
import { agentActionsTable, db, phoneCallsTable, type PhoneCallRow } from "@workspace/db";
import { and, desc, eq, gte, isNotNull, notInArray, sql } from "drizzle-orm";
import { env } from "../../config/env";
import { HttpError, iso, notFound } from "../../lib/http";
import { logger } from "../../lib/logger";
import { Trace } from "../../ai/tracer";
import { executeTool, getTool } from "../../ai/tools";
import { addTimelineEvent, loadPatient, patientContextText } from "../patient";
import { toUser } from "../realtime";
import { BolnaError, bolnaRequest, usableSlots } from "./client";
import { ensureAgent, languageCode, languageLabel } from "./agent";
import { createPendingAction } from "../agentActions";

/** Bolna statuses after which nothing changes any more. */
export const FINAL_STATUSES = ["completed", "no-answer", "busy", "failed", "canceled", "stopped", "error", "balance-low"];
const SCHEDULED = ["scheduled", "rescheduled"];
const MAX_CALLS_PER_DAY = 12;
const TOKEN_TTL_MS = 3 * 60 * 60_000;

export type CallPhase = "scheduled" | "connecting" | "ringing" | "live" | "ended" | "missed" | "canceled" | "failed";

export function phaseOf(status: string): CallPhase {
  if (SCHEDULED.includes(status)) return "scheduled";
  if (status === "ringing") return "ringing";
  if (status === "in-progress" || status === "call-disconnected") return "live";
  if (status === "completed") return "ended";
  if (status === "no-answer" || status === "busy") return "missed";
  if (status === "canceled" || status === "stopped") return "canceled";
  if (status === "failed" || status === "error" || status === "balance-low") return "failed";
  return "connecting";
}

/** India-first E.164 normalisation. Returns null when it cannot be a phone number. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.replace(/[\s\-().]/g, "");
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  if (!s.startsWith("+")) {
    if (/^0\d{10}$/.test(s)) s = s.slice(1);
    if (/^[6-9]\d{9}$/.test(s)) s = `+91${s}`;
    else if (/^91[6-9]\d{9}$/.test(s)) s = `+${s}`;
    else return null;
  }
  return /^\+\d{8,15}$/.test(s) ? s : null;
}

function maskPhone(p: string) {
  return p.length > 6 ? `${p.slice(0, p.length - 7)}${"•".repeat(3)}${p.slice(-4)}` : p;
}

type TranscriptLine = { role: "agent" | "patient"; text: string };

export function parseTranscript(t: string | null): TranscriptLine[] {
  if (!t) return [];
  const out: TranscriptLine[] = [];
  for (const raw of t.split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(assistant|agent|bot|user|human|patient)\s*:\s*(.*)$/i);
    if (m) {
      const role: TranscriptLine["role"] = /^(assistant|agent|bot)$/i.test(m[1]!) ? "agent" : "patient";
      const text = m[2]!.trim();
      if (text) out.push({ role, text });
    } else if (out.length) {
      out[out.length - 1]!.text += ` ${line}`;
    } else {
      out.push({ role: "agent", text: line });
    }
  }
  return out;
}

export function toPhoneCall(c: PhoneCallRow) {
  const extracted = c.extracted ?? null;
  return {
    id: c.id,
    status: c.status,
    phase: phaseOf(c.status),
    toPhone: maskPhone(c.toPhone),
    purpose: c.purpose,
    language: c.language,
    languageLabel: languageLabel(c.language),
    scheduledAt: iso(c.scheduledAt),
    startedAt: iso(c.startedAt),
    endedAt: iso(c.endedAt),
    durationSec: c.durationSec,
    costCents: c.costCents,
    account: c.keySlot,
    summary: c.summary,
    transcript: parseTranscript(c.transcript),
    hasRecording: !!c.recordingUrl,
    error: c.error,
    terminationReason: c.terminationReason,
    extracted,
    runId: c.runId,
    createdAt: iso(c.createdAt)!,
    updatedAt: iso(c.updatedAt)!,
  };
}

function notify(c: PhoneCallRow) {
  toUser(c.patientId, { type: "call_update", callId: c.id, status: c.status, phase: phaseOf(c.status) });
}

/** Updates a call only while it is still in `status`; returns null when another path moved it first. */
async function updateIf(id: number, status: string, patch: Partial<typeof phoneCallsTable.$inferInsert>) {
  const [row] = await db
    .update(phoneCallsTable)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(phoneCallsTable.id, id), eq(phoneCallsTable.status, status)))
    .returning();
  if (row) notify(row);
  return row ?? null;
}

async function readCall(id: number) {
  const [row] = await db.select().from(phoneCallsTable).where(eq(phoneCallsTable.id, id));
  return row!;
}

async function update(id: number, patch: Partial<typeof phoneCallsTable.$inferInsert>) {
  const [row] = await db
    .update(phoneCallsTable)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(phoneCallsTable.id, id))
    .returning();
  if (row) notify(row);
  return row!;
}

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** Bolna rejects "Z"; it wants an explicit numeric offset. */
const bolnaTime = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "+00:00");

function greeting(lang: string, firstName: string, scheduled: boolean): string {
  const why = scheduled ? "for your scheduled check-in" : "as you asked";
  switch (lang) {
    case "hi":
      return `नमस्ते ${firstName} जी, मैं पल्सलाइन से आपकी हेल्थ असिस्टेंट बोल रही हूँ। क्या अभी बात करने का सही समय है?`;
    case "ta":
      return `வணக்கம் ${firstName}, நான் பல்ஸ்லைனிலிருந்து உங்கள் ஹெல்த் அசிஸ்டன்ட் பேசுகிறேன். இப்போது பேசலாமா?`;
    case "te":
      return `నమస్కారం ${firstName} గారు, నేను పల్స్‌లైన్ నుండి మీ హెల్త్ అసిస్టెంట్‌ని. ఇప్పుడు మాట్లాడవచ్చా?`;
    case "kn":
      return `ನಮಸ್ಕಾರ ${firstName}, ನಾನು ಪಲ್ಸ್‌ಲೈನ್‌ನಿಂದ ನಿಮ್ಮ ಹೆಲ್ತ್ ಅಸಿಸ್ಟೆಂಟ್. ಈಗ ಮಾತನಾಡಬಹುದೇ?`;
    case "ml":
      return `നമസ്കാരം ${firstName}, ഞാൻ പൾസ്‌ലൈനിൽ നിന്ന് നിങ്ങളുടെ ഹെൽത്ത് അസിസ്റ്റന്റാണ്. ഇപ്പോൾ സംസാരിക്കാമോ?`;
    case "mr":
      return `नमस्कार ${firstName}, मी पल्सलाइनमधून तुमची हेल्थ असिस्टंट बोलतेय. आत्ता बोलायला वेळ आहे का?`;
    case "bn":
      return `নমস্কার ${firstName}, আমি পালসলাইন থেকে আপনার হেলথ অ্যাসিস্ট্যান্ট বলছি। এখন কথা বলা যাবে?`;
    case "gu":
      return `નમસ્તે ${firstName}, હું પલ્સલાઇનથી તમારી હેલ્થ આસિસ્ટન્ટ બોલું છું. શું અત્યારે વાત કરી શકીએ?`;
    default:
      return `Hello ${firstName}, this is your PulseLine care assistant calling ${why}. Is this a good time to talk?`;
  }
}

function todayIst(): string {
  return new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export type PlaceCallInput = { patientId: number; requestedBy: number; purpose?: string | null; scheduledAt?: Date | null; language?: string | null };

/** Readiness for the call buttons: is calling set up, and can this patient be called? */
export async function callSetup(patientId: number) {
  const { user, profile } = await loadPatient(patientId);
  const phone = normalizePhone(user.phone);
  return {
    enabled: env.bolnaKeys.length > 0,
    accounts: env.bolnaKeys.length,
    toolsEnabled: !!env.publicUrl,
    phone: phone ? maskPhone(phone) : null,
    phoneOnProfile: !!user.phone,
    phoneValid: !!phone,
    language: languageCode(profile?.language),
    languageLabel: languageLabel(languageCode(profile?.language)),
  };
}

export async function placeCall(input: PlaceCallInput) {
  if (!env.bolnaKeys.length) throw new HttpError(503, "Calling not set up: add BOLNA_API_KEY_1 (and optionally _2, _3) to enable real phone calls.");
  const { user, profile } = await loadPatient(input.patientId);
  const phone = normalizePhone(user.phone);
  if (!user.phone) throw new HttpError(400, "Add your phone number to your profile first, so PulseLine knows where to call.");
  if (!phone) throw new HttpError(400, "The phone number on your profile does not look valid. Use a 10-digit Indian mobile number or +country code.");

  const scheduledAt = input.scheduledAt ?? null;
  if (scheduledAt) {
    const ahead = scheduledAt.getTime() - Date.now();
    if (ahead < 3 * 60_000) throw new HttpError(400, "Pick a time at least 3 minutes from now.");
    if (ahead > 30 * 24 * 60 * 60_000) throw new HttpError(400, "Calls can be scheduled up to 30 days ahead.");
  } else {
    const [active] = await db
      .select({ id: phoneCallsTable.id })
      .from(phoneCallsTable)
      .where(and(eq(phoneCallsTable.patientId, input.patientId), notInArray(phoneCallsTable.status, [...FINAL_STATUSES, ...SCHEDULED])))
      .limit(1);
    if (active) throw new HttpError(409, "A call to your phone is already in progress.");
  }
  const [{ n }] = (await db
    .select({ n: sql<number>`count(*)::int` })
    .from(phoneCallsTable)
    .where(and(eq(phoneCallsTable.patientId, input.patientId), gte(phoneCallsTable.createdAt, new Date(Date.now() - 24 * 60 * 60_000))))) as [{ n: number }];
  if (n >= MAX_CALLS_PER_DAY) throw new HttpError(429, `That is ${MAX_CALLS_PER_DAY} calls in the last 24 hours. Please try again later.`);

  const language = languageCode(input.language ?? profile?.language);
  const purpose = input.purpose?.trim().slice(0, 300) || null;
  const agentPurpose = purpose || (scheduledAt ? "A scheduled check-in on how the patient is doing and their medicines." : "The patient asked PulseLine to call them. Ask how you can help.");
  const token = randomBytes(18).toString("base64url");
  const [call] = await db
    .insert(phoneCallsTable)
    .values({
      patientId: input.patientId,
      requestedBy: input.requestedBy,
      toPhone: phone,
      purpose,
      language,
      scheduledAt,
      status: "pending",
      tokenHash: hashToken(token),
    })
    .returning();

  const context = await patientContextText(input.patientId).catch(() => `Name: ${user.name}`);
  const firstName = user.name.split(/\s+/)[0] || user.name;
  const userData = {
    patient_name: user.name,
    patient_context: context.slice(0, 3500),
    call_purpose: agentPurpose,
    today: todayIst(),
    language_name: languageLabel(language),
    greeting: greeting(language, firstName, !!scheduledAt),
    call_token: token,
    agent_language: language,
    timezone: "Asia/Kolkata",
  };

  const attempts: { slot: number; ok: boolean; error?: string | null; at: string }[] = [];
  let lastErr: BolnaError | null = null;
  let notVerified = 0;
  let unknownOutcome = false;
  const asBolna = (err: unknown) => (err instanceof BolnaError ? err : new BolnaError("server", err instanceof Error ? err.message : String(err), 0));
  const note = (slot: number, e: BolnaError) => {
    attempts.push({ slot, ok: false, error: `${e.kind}: ${e.message}`.slice(0, 200), at: new Date().toISOString() });
    logger.warn({ callId: call!.id, slot, kind: e.kind, err: e.message }, "Bolna account could not place the call");
    lastErr = e;
  };

  for (const slot of usableSlots()) {
    // The patient may have canceled while an earlier account was being tried.
    const current = await readCall(call!.id);
    if (current.status !== "pending") return current;

    let agentId: string;
    try {
      agentId = await ensureAgent(slot);
    } catch (err) {
      // No call exists yet, so any failure here is safe to retry on another account.
      const e = asBolna(err);
      note(slot, e);
      if (!e.rotate) break;
      continue;
    }

    let executionId: string | undefined;
    let providerStatus: string | undefined;
    try {
      const out = await bolnaRequest<{ execution_id?: string; status?: string }>(slot, "POST", "/call", {
        agent_id: agentId,
        recipient_phone_number: phone,
        user_data: userData,
        ...(scheduledAt ? { scheduled_at: bolnaTime(scheduledAt) } : {}),
      });
      executionId = out.execution_id;
      providerStatus = out.status;
    } catch (err) {
      const e = asBolna(err);
      note(slot, e);
      if (e.kind === "not_verified") notVerified += 1;
      // A timeout or server error may still have created a real call. Never place a
      // second billable call to the same phone when the first one's outcome is unknown.
      if (e.kind === "network" || e.kind === "server") {
        unknownOutcome = true;
        break;
      }
      if (!e.rotate) break;
      continue;
    }
    if (!executionId) {
      note(slot, new BolnaError("server", "Bolna accepted the request but returned no call id", 200));
      unknownOutcome = true;
      break;
    }

    attempts.push({ slot, ok: true, at: new Date().toISOString() });
    logger.info({ callId: call!.id, slot, executionId, scheduled: !!scheduledAt }, "Bolna call placed");
    const placed = await updateIf(call!.id, "pending", {
      keySlot: slot,
      agentId,
      executionId,
      status: scheduledAt ? "scheduled" : providerStatus || "queued",
      attempts,
    });
    if (placed) return placed;
    // Canceled while the request was in flight: stop the call Bolna just accepted.
    await bolnaRequest(slot, "POST", `/call/${executionId}/stop`).catch((err) =>
      logger.warn({ callId: call!.id, executionId, err: String(err) }, "Could not stop a call canceled during placement"),
    );
    const [canceled] = await db
      .update(phoneCallsTable)
      .set({ keySlot: slot, agentId, executionId, attempts, updatedAt: new Date() })
      .where(eq(phoneCallsTable.id, call!.id))
      .returning();
    return canceled!;
  }

  const err = lastErr as BolnaError | null;
  let message: string;
  if (unknownOutcome) {
    message = "We could not confirm the call was placed because the calling provider did not answer in time. If your phone does not ring within a minute, try again.";
  } else if (notVerified > 0 && notVerified === attempts.length) {
    message = `Your number ${maskPhone(phone)} is not verified with the calling provider. On a Bolna trial account, open the Bolna dashboard, go to Settings > Verified numbers, add this exact number and confirm the code, then try again.`;
  } else if (err && err.rotate) {
    message = "All calling accounts are busy, rate-limited or out of credit right now. Please try again in a few minutes.";
  } else {
    message = `The call could not be placed: ${err?.message ?? "no calling account is available"}`;
  }
  const failed = await updateIf(call!.id, "pending", { status: "failed", error: message, attempts, endedAt: new Date() });
  if (!failed) return readCall(call!.id); // canceled meanwhile; nothing was placed
  await finalize(failed).catch(() => undefined);
  const status = unknownOutcome ? 504 : notVerified > 0 && notVerified === attempts.length ? 400 : err?.rotate ? 503 : 502;
  throw new HttpError(status, message);
}

export async function getCall(patientId: number, id: number) {
  const [c] = await db.select().from(phoneCallsTable).where(and(eq(phoneCallsTable.id, id), eq(phoneCallsTable.patientId, patientId)));
  if (!c) throw notFound("Call not found");
  return c;
}

export async function listCalls(patientId: number) {
  return db.select().from(phoneCallsTable).where(eq(phoneCallsTable.patientId, patientId)).orderBy(desc(phoneCallsTable.createdAt)).limit(50);
}

export async function cancelCall(patientId: number, id: number) {
  let c = await getCall(patientId, id);
  if (c.status === "pending" && !c.executionId) {
    // Placement is still running. Claim the cancel; placeCall sees it and stops
    // any call Bolna accepts in the meantime.
    const row = await updateIf(c.id, "pending", { status: "canceled", endedAt: new Date(), terminationReason: "Canceled by patient" });
    if (row) {
      await finalize(row);
      return row;
    }
    c = await getCall(patientId, id);
  }
  if (FINAL_STATUSES.includes(c.status)) throw new HttpError(409, "This call has already ended.");
  if (["in-progress", "call-disconnected"].includes(c.status)) throw new HttpError(409, "The call is already connected. Just hang up on your phone.");
  if (c.executionId && c.keySlot) {
    try {
      await bolnaRequest(c.keySlot, "POST", `/call/${c.executionId}/stop`);
    } catch (err) {
      // It may have just connected or ended: read the real status and report it.
      const fresh = await refreshCall(c).catch(() => c);
      if (FINAL_STATUSES.includes(fresh.status)) return fresh;
      throw new HttpError(409, `Could not cancel the call: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const [row] = await db
    .update(phoneCallsTable)
    .set({ status: "canceled", endedAt: new Date(), terminationReason: "Canceled by patient", updatedAt: new Date() })
    .where(and(eq(phoneCallsTable.id, c.id), notInArray(phoneCallsTable.status, FINAL_STATUSES)))
    .returning();
  if (!row) return getCall(patientId, id);
  notify(row);
  await finalize(row);
  return row;
}

type Execution = {
  status?: string;
  conversation_duration?: number;
  total_cost?: number;
  transcript?: string;
  summary?: string | null;
  extracted_data?: Record<string, unknown> | null;
  error_message?: string | null;
  initiated_at?: string;
  created_at?: string;
  updated_at?: string;
  telephony_data?: { recording_url?: string | null; hangup_reason?: string | null; duration?: string | number | null } | null;
  termination_reason?: string | null;
};

/** Pulls the latest state of a call from Bolna and stores it. */
export async function refreshCall(c: PhoneCallRow): Promise<PhoneCallRow> {
  if (!c.executionId || !c.keySlot) return c;
  const ex = await bolnaRequest<Execution>(c.keySlot, "GET", `/executions/${c.executionId}`);
  const status = (ex.status || c.status).toLowerCase();
  const patch: Partial<typeof phoneCallsTable.$inferInsert> = {};
  if (status !== c.status) patch.status = status;
  if ((status === "in-progress" || status === "ringing") && !c.startedAt) patch.startedAt = new Date();
  if (ex.transcript && ex.transcript !== c.transcript) patch.transcript = ex.transcript;
  if (ex.summary && ex.summary !== c.summary) patch.summary = ex.summary;
  if (ex.extracted_data && Object.keys(ex.extracted_data).length) patch.extracted = ex.extracted_data;
  const rec = ex.telephony_data?.recording_url;
  if (rec && rec !== c.recordingUrl) patch.recordingUrl = rec;
  if (ex.conversation_duration != null) patch.durationSec = Math.round(Number(ex.conversation_duration));
  if (ex.total_cost != null) patch.costCents = Math.round(Number(ex.total_cost));
  const reason = ex.termination_reason ?? ex.telephony_data?.hangup_reason ?? null;
  if (reason && reason !== c.terminationReason) patch.terminationReason = String(reason).slice(0, 200);
  if (ex.error_message && ex.error_message !== c.error) patch.error = ex.error_message.slice(0, 500);
  if (FINAL_STATUSES.includes(status) && !c.endedAt) patch.endedAt = new Date();
  if (!Object.keys(patch).length) {
    // Still bump updatedAt so the sweeper rotates through calls fairly.
    await db.update(phoneCallsTable).set({ updatedAt: new Date() }).where(eq(phoneCallsTable.id, c.id));
    return c;
  }
  const row = await update(c.id, patch);
  if (FINAL_STATUSES.includes(row.status)) await finalize(row);
  return row;
}

/** Once per call: trace it for AI observability and add it to the patient's timeline. */
async function finalize(c: PhoneCallRow) {
  if (c.runId) return;
  // Claim first so the sweeper and a webhook never trace twice.
  const [claimed] = await db
    .update(phoneCallsTable)
    .set({ runId: -1 })
    .where(and(eq(phoneCallsTable.id, c.id), sql`${phoneCallsTable.runId} is null`))
    .returning({ id: phoneCallsTable.id });
  if (!claimed) return;
  const trace = new Trace("phone_call", "bolna", c.patientId, c.purpose ?? (c.scheduledAt ? "Scheduled phone check-in" : "Phone call requested by patient"));
  trace.lastModel = "bolna:gpt-4.1-mini";
  trace.note("place", `Placed on Bolna account ${c.keySlot ?? "-"}`, c.executionId ? "ok" : "error", c.executionId ?? c.error ?? undefined);
  trace.note("call", `Call ${c.status}${c.durationSec ? ` (${c.durationSec}s)` : ""}`, c.status === "completed" ? "ok" : "error", c.terminationReason ?? c.error ?? undefined);
  if (c.summary) trace.note("summary", "Bolna call summary", "ok");
  const ok = c.status === "completed";
  const runId = await trace.finish({ output: c.summary || c.error || `Call ${c.status}`, status: ok ? "ok" : "error" });
  await db.update(phoneCallsTable).set({ runId: runId ?? null }).where(eq(phoneCallsTable.id, c.id));
  if (ok) {
    await addTimelineEvent({
      patientId: c.patientId,
      occurredAt: c.startedAt ?? c.createdAt,
      kind: "call",
      title: "Phone call with PulseLine Care",
      description: c.summary?.slice(0, 500) ?? (c.durationSec ? `${Math.round(c.durationSec / 60) || 1} min call` : null),
      refType: "phone_call",
      refId: c.id,
    }).catch((err) => logger.warn({ err: String(err) }, "Timeline event for call failed"));
  }
}

let sweeping = false;
export async function sweepCalls() {
  if (sweeping) return;
  sweeping = true;
  try {
    const rows = await db
      .select()
      .from(phoneCallsTable)
      .where(
        and(
          notInArray(phoneCallsTable.status, [...FINAL_STATUSES, "pending"]),
          isNotNull(phoneCallsTable.executionId),
          // Far-off scheduled calls only need a look every 10 minutes. Filtered here,
          // before the limit, so they can never crowd live calls out of the batch.
          sql`not (${phoneCallsTable.scheduledAt} is not null and ${phoneCallsTable.scheduledAt} > now() + interval '3 minutes' and ${phoneCallsTable.updatedAt} > now() - interval '10 minutes')`,
        ),
      )
      // Calls that are (about to be) live first, then the least recently checked.
      .orderBy(sql`(${phoneCallsTable.scheduledAt} is not null and ${phoneCallsTable.scheduledAt} > now() + interval '3 minutes')`, phoneCallsTable.updatedAt)
      .limit(15);
    const now = Date.now();
    for (const c of rows) {
      try {
        await refreshCall(c);
      } catch (err) {
        const age = now - (c.scheduledAt?.getTime() ?? c.createdAt.getTime());
        if (err instanceof BolnaError && err.kind === "not_found" && age > 10 * 60_000) {
          const row = await update(c.id, { status: "error", error: "The calling provider has no record of this call.", endedAt: new Date() });
          await finalize(row);
        }
      }
    }
    // A call that never got to Bolna (server restarted mid-request) is failed after a minute.
    await db
      .update(phoneCallsTable)
      .set({ status: "failed", error: "The call was interrupted before it was placed.", endedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(phoneCallsTable.status, "pending"), sql`${phoneCallsTable.createdAt} < now() - interval '2 minutes'`));
  } catch (err) {
    logger.warn({ err: String(err) }, "Call sweep failed");
  } finally {
    sweeping = false;
  }
}

export function startCallSweeper() {
  if (!env.bolnaKeys.length) return;
  setInterval(() => void sweepCalls(), 5_000).unref();
  // Provision agents in the background so the first call is fast.
  setTimeout(() => {
    for (const { slot } of env.bolnaKeys) ensureAgent(slot).catch((err) => logger.warn({ slot, err: String(err) }, "Bolna agent provisioning failed"));
  }, 3_000).unref();
}

/** Webhook from Bolna: treat it as a hint and re-read the execution with our key. */
export async function onWebhook(slot: number, executionId: string) {
  const [c] = await db
    .select()
    .from(phoneCallsTable)
    .where(and(eq(phoneCallsTable.executionId, executionId), eq(phoneCallsTable.keySlot, slot)));
  if (c && !FINAL_STATUSES.includes(c.status)) await refreshCall(c);
}

// ---------------------------------------------------------------------------
// Tools the Bolna agent calls on PulseLine during a live call.
// ---------------------------------------------------------------------------

async function callForToken(slot: number, token: string) {
  if (!token) return null;
  const [c] = await db
    .select()
    .from(phoneCallsTable)
    .where(and(eq(phoneCallsTable.tokenHash, hashToken(token)), eq(phoneCallsTable.keySlot, slot)));
  if (!c) return null;
  const start = c.scheduledAt ?? c.createdAt;
  if (Date.now() - start.getTime() > TOKEN_TTL_MS) return null;
  if (["canceled", "stopped", "failed", "error", "balance-low"].includes(c.status)) return null;
  return c;
}

export async function runCallTool(slot: number, name: string, body: Record<string, unknown>): Promise<string> {
  const c = await callForToken(slot, String(body.call_token ?? ""));
  if (!c) throw new HttpError(401, "Unknown or expired call");
  const s = (k: string) => (typeof body[k] === "string" ? (body[k] as string).trim() : body[k] == null ? "" : String(body[k]));
  const ctx = { patientId: c.patientId, actorId: c.patientId };
  logger.info({ callId: c.id, tool: name }, "Bolna call tool");

  const propose = async (tool: string, args: Record<string, unknown>) => {
    const def = getTool(tool)!;
    let title = tool;
    try {
      title = def.title ? def.title(args) : tool;
    } catch {
      /* keep tool name */
    }
    await createPendingAction({
      userId: c.patientId,
      tool,
      title,
      summary: "Suggested on your PulseLine phone call. Approve it in the app.",
      args,
      risk: def.risk,
    });
    toUser(c.patientId, { type: "actions_changed" });
    return `Saved for approval: "${title}". Tell the patient it is waiting in their PulseLine app to approve.`;
  };

  switch (name) {
    case "get_today_plan":
      return (await executeTool("get_schedule", ctx, {})).slice(0, 3000);
    case "list_medications":
      return (await executeTool("list_medications", ctx, {})).slice(0, 3000);
    case "search_records":
      return (await executeTool("search_records", ctx, { query: s("query") || "recent results" })).slice(0, 3000);
    case "find_nearby_hospitals": {
      const raw = await executeTool("find_nearby_hospitals", ctx, { limit: 4 });
      try {
        const out = JSON.parse(raw) as { hospitals?: { id: number; name: string; distanceKm: number | null; openNow: boolean; phone: string }[] };
        return JSON.stringify((out.hospitals ?? []).map((h) => ({ organization_id: h.id, name: h.name, distance_km: h.distanceKm, open_now: h.openNow, phone: h.phone })));
      } catch {
        return raw.slice(0, 2000);
      }
    }
    case "create_reminder":
      if (!s("title")) return "Need a title for the reminder.";
      return propose("create_reminder", { title: s("title"), when: s("time") || s("when"), kind: "task" });
    case "request_appointment": {
      const orgId = Number(s("organization_id"));
      const when = new Date(s("starts_at"));
      if (!Number.isFinite(orgId)) return "Need an organization_id from find_nearby_hospitals first.";
      if (Number.isNaN(when.getTime())) return "starts_at must be a date and time like 2026-12-01T10:30:00+05:30.";
      return propose("request_appointment", { organizationId: orgId, startsAt: when.toISOString(), reason: s("reason") || null });
    }
    case "raise_emergency": {
      if (!/^(yes|true|y|haan|ha)$/i.test(s("patient_confirmed"))) {
        return "Not raised. Ask the patient one short yes or no question to confirm, and tell them to call 108 if it is serious.";
      }
      const raw = await executeTool("raise_emergency", ctx, { message: s("message") || "Emergency reported on a PulseLine phone call" });
      toUser(c.patientId, { type: "emergency_update" });
      return `${raw.slice(0, 500)} Tell the patient hospitals are being alerted and to also call 108 for an ambulance.`;
    }
    default:
      throw new HttpError(404, "Unknown tool");
  }
}

/** Calls placed per account in the last 24 hours, for the admin panel. */
export async function callsPerSlot() {
  const rows = await db
    .select({ slot: phoneCallsTable.keySlot, n: sql<number>`count(*)::int` })
    .from(phoneCallsTable)
    .where(and(gte(phoneCallsTable.createdAt, new Date(Date.now() - 24 * 60 * 60_000)), isNotNull(phoneCallsTable.keySlot)))
    .groupBy(phoneCallsTable.keySlot);
  return new Map(rows.map((r) => [r.slot!, r.n]));
}

export async function recentCallsAdmin(limit = 20) {
  return db.select().from(phoneCallsTable).orderBy(desc(phoneCallsTable.createdAt)).limit(limit);
}

