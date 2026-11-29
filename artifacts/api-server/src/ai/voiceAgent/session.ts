import { WebSocket, type RawData } from "ws";
import {
  agentActionsTable,
  conversationsTable,
  db,
  messagesTable,
  type AgentActionRow,
  type TriageData,
  type UserRow,
} from "@workspace/db";
import { and, desc, eq, isNull } from "drizzle-orm";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { decideAgentAction } from "../../services/agentActions";
import { toAction } from "../../services/serializers";
import { getSettings } from "../../services/settings";
import { isClearCurrentEmergency, ruleTriage } from "../guardrails";
import { executeTool, getTool } from "../tools";
import { Trace } from "../tracer";
import { buildCallSettings, LISTEN_MODEL, VOICE } from "./settings";

/**
 * One live voice call: browser <-> this server <-> Deepgram Voice Agent.
 *
 * The browser streams 16 kHz linear16 mic audio; Deepgram streams 24 kHz
 * linear16 agent audio back. The Deepgram key and the Groq key stay here.
 * Function calls are executed on this server as the signed-in patient, and
 * every call is persisted as a conversation plus one traced AI run.
 */
const DEEPGRAM_AGENT_URL = "wss://agent.deepgram.com/v1/agent/converse";
const MAX_CALL_MS = 20 * 60_000;
const KEEPALIVE_IDLE_MS = 6_000;
const MAX_AUDIO_FRAME = 64 * 1024;

type Json = Record<string, unknown>;

/** Card events rendered live in the call screen. */
export type CallCard =
  | { kind: "action"; action: ReturnType<typeof toAction> }
  | { kind: "hospitals"; hospitals: unknown[]; locationSource: string }
  | { kind: "appointment"; appointment: unknown }
  | { kind: "triage"; triage: TriageData }
  | { kind: "emergency"; emergencyId: number; status: string; hospitalsContacted: number };

const TOOL_LABELS: Record<string, string> = {
  get_profile: "Reading your profile",
  search_records: "Searching your records",
  list_medications: "Checking your medicines",
  get_schedule: "Checking your schedule",
  get_timeline: "Reading your Pulse Line",
  find_organizations: "Looking up hospitals",
  find_nearby_hospitals: "Finding hospitals near you",
  create_reminder: "Preparing a reminder",
  add_medication: "Preparing a medicine",
  log_symptom: "Preparing a Pulse Line note",
  create_care_request: "Preparing a message to a hospital",
  request_appointment: "Preparing a visit request",
  raise_emergency: "Alerting nearby hospitals",
  confirm_action: "Doing it now",
  decline_action: "Cancelling",
};

const active = new Map<number, CallSession>();

function parseArgs(raw: unknown): Json {
  if (raw && typeof raw === "object") return raw as Json;
  try {
    const v = JSON.parse(String(raw ?? "{}"));
    return v && typeof v === "object" ? (v as Json) : {};
  } catch {
    return {};
  }
}

function safeJson(text: string): Json | null {
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null;
  } catch {
    return null;
  }
}

export class CallSession {
  private dg: WebSocket | null = null;
  private trace: Trace;
  private started = Date.now();
  private settingsApplied = false;
  private closed = false;
  private conversationId: number | null;
  private titled = false;
  private lastAudioAt = 0;
  private keepAlive: ReturnType<typeof setInterval> | null = null;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;
  private cancelled = new Set<string>();
  private pendingToolCalls: Json[] = [];
  private lastAssistantMessageId: number | null = null;
  private injected = new Set<string>();
  private injectQueue: string[] = [];
  private lastInjection: string | null = null;
  /** Serialises DB writes (conversation row, then transcript lines) in arrival order. */
  private seq: Promise<void> = Promise.resolve();
  private redFlag: TriageData | null = null;
  private firedRules = new Set<string>();
  private guardrails = true;
  private autoApproveLow = false;
  private thinkModel = "";
  private fallbackModel = "";
  private usedFallback = false;
  private latencies: number[] = [];
  private turns = { user: 0, assistant: 0 };
  private transcript: string[] = [];

  constructor(
    private client: WebSocket,
    private user: UserRow,
    opts: { conversationId: number | null },
  ) {
    this.conversationId = opts.conversationId;
    this.trace = new Trace("voice_call_agent", "call", user.id, "Live voice call");
  }

  // ------------------------------------------------------------------ lifecycle
  async start() {
    active.get(this.user.id)?.end("replaced by a newer call");
    active.set(this.user.id, this);

    this.client.on("message", (data, isBinary) => this.onClient(data, isBinary));
    this.client.on("close", () => this.end("caller hung up"));
    this.client.on("error", () => this.end("caller connection error"));

    if (!env.deepgramApiKey) {
      this.send({ type: "error", code: "key_missing", message: "Voice key not set (DEEPGRAM_API_KEY)." });
      this.closed = true;
      active.delete(this.user.id);
      this.client.close(4001, "DEEPGRAM_API_KEY not set");
      return;
    }

    const settings = await getSettings();
    this.guardrails = settings.triageGuardrails;
    this.autoApproveLow = settings.autoApproveLowRiskActions;

    // Continue an existing conversation only if it belongs to this patient.
    if (this.conversationId) {
      const [c] = await db
        .select()
        .from(conversationsTable)
        .where(and(eq(conversationsTable.id, this.conversationId), eq(conversationsTable.userId, this.user.id)));
      if (!c) this.conversationId = null;
      else this.titled = true;
    }

    const built = await this.trace.step("setup", "Prepare call (patient context, tools, voice)", () =>
      buildCallSettings(this.user, { conversationId: this.conversationId }),
    );
    this.thinkModel = built.thinkModel;
    this.fallbackModel = built.fallbackModel;
    this.trace.lastModel = this.thinkModel;
    if (!built.groqModel) {
      if (!env.groqApiKey) this.trace.keyMissing.add("GROQ_API_KEY");
      this.trace.note("think", "Groq unavailable for voice", "skipped", `using Deepgram managed ${this.fallbackModel}`);
    }
    if (this.closed) return;

    const t0 = Date.now();
    const dg = new WebSocket(DEEPGRAM_AGENT_URL, { headers: { Authorization: `Token ${env.deepgramApiKey}` } });
    this.dg = dg;
    dg.on("message", (data, isBinary) => this.onDeepgram(data, isBinary, built.settings, t0));
    dg.on("error", (err) => {
      logger.warn({ err: err.message }, "Deepgram agent socket error");
      if (!this.settingsApplied) this.fail("connect_failed", "Couldn't reach the voice service.");
    });
    dg.on("close", (code, reason) => {
      if (this.closed) return;
      const why = reason.toString() || `code ${code}`;
      if (!this.settingsApplied) this.fail("connect_failed", `Voice service closed the call (${why}).`);
      else this.end(`voice service closed (${why})`);
    });

    this.maxTimer = setTimeout(() => this.end("20 minute limit"), MAX_CALL_MS);
    this.keepAlive = setInterval(() => {
      if (this.settingsApplied && Date.now() - this.lastAudioAt > KEEPALIVE_IDLE_MS) this.toDeepgram({ type: "KeepAlive" });
    }, 5_000);
  }

  private fail(code: string, message: string) {
    if (this.closed) return;
    this.trace.note("connect", "Connect to Deepgram Voice Agent", "error", message);
    this.send({ type: "error", code, message });
    void this.end(message, "error");
  }

  async end(reason: string, status?: "ok" | "error") {
    if (this.closed) return;
    this.closed = true;
    if (active.get(this.user.id) === this) active.delete(this.user.id);
    if (this.keepAlive) clearInterval(this.keepAlive);
    if (this.maxTimer) clearTimeout(this.maxTimer);
    try {
      if (this.dg && this.dg.readyState <= WebSocket.OPEN) this.dg.close();
    } catch {
      /* already gone */
    }

    await this.seq;
    const seconds = Math.round((Date.now() - this.started) / 1000);
    if (this.latencies.length) {
      const avg = this.latencies.reduce((a, b) => a + b, 0) / this.latencies.length;
      this.trace.note("latency", "Voice reply latency", "ok", `avg ${avg.toFixed(2)}s over ${this.latencies.length} replies`);
    }
    this.trace.note("call", "Call ended", status === "error" ? "error" : "ok", `${reason} · ${seconds}s · ${this.turns.user} patient / ${this.turns.assistant} agent turns`);

    // A call that never connected and never spoke isn't worth a conversation, but still gets a trace.
    if (this.pendingToolCalls.length && this.lastAssistantMessageId) {
      await this.patchLastAssistant({ toolCalls: this.pendingToolCalls }).catch(() => undefined);
      this.pendingToolCalls = [];
    }
    const runId = await this.trace.finish({
      output: this.transcript.join("\n").slice(-6000) || "(no speech)",
      status: status ?? (this.settingsApplied ? (this.usedFallback ? "degraded" : "ok") : "error"),
      safetyFlag: this.redFlag?.guardrail ?? null,
    });
    if (runId && this.conversationId) {
      await db
        .update(agentActionsTable)
        .set({ runId })
        .where(and(eq(agentActionsTable.conversationId, this.conversationId), isNull(agentActionsTable.runId)))
        .catch(() => undefined);
      if (this.lastAssistantMessageId) await this.patchLastAssistant({ runId }).catch(() => undefined);
      await db.update(conversationsTable).set({ updatedAt: new Date() }).where(eq(conversationsTable.id, this.conversationId)).catch(() => undefined);
    }
    this.send({ type: "ended", reason, conversationId: this.conversationId, runId, seconds });
    try {
      if (this.client.readyState === WebSocket.OPEN) this.client.close(1000, "call ended");
    } catch {
      /* ignore */
    }
  }

  private ordered(fn: () => Promise<void>) {
    this.seq = this.seq.then(fn).catch((err) => logger.warn({ err: String(err) }, "Voice call persistence failed"));
  }

  // ------------------------------------------------------------------ transport
  private send(event: Json) {
    if (this.client.readyState === WebSocket.OPEN) this.client.send(JSON.stringify(event));
  }

  private toDeepgram(msg: Json) {
    if (this.dg?.readyState === WebSocket.OPEN) this.dg.send(JSON.stringify(msg));
  }

  private onClient(data: RawData, isBinary: boolean) {
    if (this.closed) return;
    if (isBinary) {
      if (!this.settingsApplied || this.dg?.readyState !== WebSocket.OPEN) return;
      const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
      if (buf.length === 0 || buf.length > MAX_AUDIO_FRAME || buf.length % 2 !== 0) return;
      this.lastAudioAt = Date.now();
      this.dg.send(buf);
      return;
    }
    const msg = safeJson(data.toString());
    if (!msg) return;
    if (msg.type === "end") void this.end("caller ended the call");
    else if (msg.type === "action_decided" && typeof msg.actionId === "number") void this.onActionTapped(msg.actionId);
    else if (msg.type === "ping") this.send({ type: "pong" });
  }

  private onDeepgram(data: RawData, isBinary: boolean, settings: Json, t0: number) {
    if (this.closed) return;
    if (isBinary) {
      if (this.client.readyState === WebSocket.OPEN) this.client.send(data, { binary: true });
      return;
    }
    const msg = safeJson(data.toString());
    if (!msg) return;
    switch (msg.type) {
      case "Welcome":
        this.toDeepgram(settings);
        break;
      case "SettingsApplied":
        this.ordered(() => this.onReady(Date.now() - t0));
        break;
      case "UserStartedSpeaking":
        this.send({ type: "user_speaking" });
        break;
      case "EndOfTurn":
      case "AgentThinking":
        this.send({ type: "state", state: "thinking" });
        break;
      case "AgentStartedSpeaking":
        this.send({ type: "state", state: "speaking" });
        break;
      case "AgentAudioDone":
        this.send({ type: "agent_audio_done" });
        this.flushInjections();
        break;
      case "ConversationText":
        this.ordered(() => this.onText(String(msg.role), String(msg.content ?? ""), String(msg.conversational_behavior ?? "default")));
        break;
      case "FunctionCallRequest":
        for (const f of (msg.functions as Json[] | undefined) ?? []) void this.onFunctionCall(f);
        break;
      case "FunctionCallCancelled":
        for (const f of (msg.functions as Json[] | undefined) ?? []) if (f.id) this.cancelled.add(String(f.id));
        break;
      case "InjectionRefused":
        // Someone was talking; put it back and retry when the agent finishes speaking.
        if (this.lastInjection) {
          this.injected.delete(this.lastInjection);
          this.injectQueue.unshift(this.lastInjection);
          this.lastInjection = null;
          setTimeout(() => this.flushInjections(), 2_500);
        }
        break;
      case "LatencyReport":
        if (typeof msg.total_latency === "number") this.latencies.push(msg.total_latency);
        break;
      case "Warning": {
        const desc = String(msg.description ?? msg.message ?? "");
        if (/think provider/i.test(desc) || String(msg.code ?? "") === "THINK_REQUEST_FAILED") {
          if (!this.usedFallback) this.trace.note("think", "Groq request failed, next provider in the chain answered", "error", desc.replace(/organization `[^`]*`/g, "organization").slice(0, 200));
          this.usedFallback = true;
          this.trace.fallbacks += 1;
        } else {
          logger.info({ warning: desc.slice(0, 300) }, "Deepgram agent warning");
        }
        break;
      }
      case "Error": {
        const desc = String(msg.description ?? msg.message ?? "Voice agent error");
        logger.warn({ code: msg.code, desc }, "Deepgram agent error");
        if (!this.settingsApplied) this.fail("connect_failed", desc.slice(0, 200));
        else {
          this.trace.note("agent", "Voice agent error", "error", `${String(msg.code ?? "")} ${desc}`.slice(0, 240));
          this.send({ type: "notice", message: "The voice agent hit a problem on that turn. Please say it again." });
        }
        break;
      }
      default:
        break;
    }
  }

  private async onReady(connectMs: number) {
    this.settingsApplied = true;
    this.lastAudioAt = Date.now();
    this.trace.note("connect", "Connected to Deepgram Voice Agent", "ok", `${connectMs}ms · listen ${LISTEN_MODEL} · think ${this.thinkModel} · speak ${VOICE}`);
    if (!this.conversationId) {
      const [c] = await db
        .insert(conversationsTable)
        .values({ userId: this.user.id, title: "Voice call", channel: "call" })
        .returning();
      this.conversationId = c!.id;
    }
    this.send({
      type: "ready",
      conversationId: this.conversationId,
      model: this.thinkModel,
      voice: VOICE,
      keyMissing: [...this.trace.keyMissing],
    });
  }

  // ------------------------------------------------------------------ transcript
  private async onText(role: string, content: string, behavior: string) {
    const text = content.trim();
    if (!text || !this.conversationId) return;
    const isUser = role === "user";
    const injected = isUser && this.injected.has(text);
    if (injected) this.injected.delete(text);

    this.send({ type: "transcript", role: isUser ? "user" : "assistant", content: text, injected, behavior });
    if (behavior !== "default") return; // backchannel / filler: show, don't save
    this.transcript.push(`${isUser ? (injected ? "[screen]" : "Patient") : "PulseLine"}: ${text}`);

    if (isUser && !injected) {
      this.turns.user += 1;
      this.applyGuardrails(text);
      if (!this.titled) {
        this.titled = true;
        this.trace.input = text;
        await db.update(conversationsTable).set({ title: `Call: ${text}`.slice(0, 60) }).where(eq(conversationsTable.id, this.conversationId));
      }
    }
    if (!isUser) this.turns.assistant += 1;

    const meta: Json = { call: true };
    if (injected) meta.injected = true;
    if (!isUser && this.pendingToolCalls.length) {
      meta.toolCalls = this.pendingToolCalls;
      this.pendingToolCalls = [];
    }
    if (!isUser && this.redFlag) meta.triage = this.redFlag;
    const [row] = await db
      .insert(messagesTable)
      .values({ conversationId: this.conversationId, role: isUser ? "user" : "assistant", content: text, meta })
      .returning({ id: messagesTable.id });
    if (!isUser) this.lastAssistantMessageId = row!.id;
  }

  private async patchLastAssistant(extra: Json) {
    if (!this.lastAssistantMessageId) return;
    const [m] = await db.select().from(messagesTable).where(eq(messagesTable.id, this.lastAssistantMessageId));
    if (!m) return;
    const meta = { ...((m.meta as Json | null) ?? {}) };
    if (Array.isArray(extra.toolCalls)) meta.toolCalls = [...((meta.toolCalls as unknown[]) ?? []), ...(extra.toolCalls as unknown[])];
    if (extra.runId) meta.runId = extra.runId;
    await db.update(messagesTable).set({ meta }).where(eq(messagesTable.id, m.id));
  }

  /** Deterministic red-flag rules run on every patient utterance, exactly like the text agent. */
  private applyGuardrails(text: string) {
    if (!this.guardrails) return;
    const hit = ruleTriage(text);
    if (!hit) return;
    const key = hit.guardrail ?? hit.urgency;
    if (this.firedRules.has(key)) return;
    if (hit.urgency === "emergency" && !isClearCurrentEmergency(text)) {
      // A red-flag word in a question, a negation, or with no clear subject: no
      // auto-dispatch. The agent checks with one question; raise_emergency then
      // needs patientConfirmed. Nudge once per rule.
      const soft = `soft:${key}`;
      if (this.firedRules.has(soft)) return;
      this.firedRules.add(soft);
      this.trace.note("guardrail", "Deterministic safety rules", "ok", `ambiguous ${hit.guardrail} mention, confirmation required`);
      this.toDeepgram({
        type: "UpdatePrompt",
        prompt:
          `SAFETY NOTE: the patient mentioned "${hit.redFlags.join(", ")}" but it may be a question, a past event or negated. ` +
          "If they are describing something happening now, tell them to call 108 and ask ONE short question before raise_emergency (patientConfirmed true only on yes). Otherwise just answer.",
      });
      return;
    }
    this.firedRules.add(key);
    this.trace.note("guardrail", "Deterministic safety rules", "ok", `${hit.urgency}: ${hit.guardrail}`);
    this.send({ type: "card", card: { kind: "triage", triage: hit } satisfies CallCard });
    if (hit.urgency === "emergency") {
      if (!this.redFlag || this.redFlag.urgency !== "emergency") this.redFlag = hit;
      this.toDeepgram({
        type: "UpdatePrompt",
        prompt:
          `SAFETY RULE FIRED (${hit.redFlags.join(", ")}). The patient may be in an emergency. ` +
          `In your next reply tell them: "${hit.recommendedAction}" and call raise_emergency right away with their words as the message (do not ask a confirming question first), then tell them nearby hospitals are being alerted and the live status is on their screen.`,
      });
    } else {
      this.redFlag ??= hit;
      this.toDeepgram({
        type: "UpdatePrompt",
        prompt: `SAFETY RULE (${hit.urgency}): ${hit.redFlags.join(", ")}. Advise: ${hit.recommendedAction} Offer to find a nearby hospital or book a visit.`,
      });
    }
  }

  // ------------------------------------------------------------------ functions
  private respond(id: string, name: string, content: string) {
    if (this.cancelled.has(id)) return;
    this.toDeepgram({ type: "FunctionCallResponse", id, name, content });
  }

  private card(card: CallCard) {
    this.send({ type: "card", card });
  }

  private recordToolCall(tool: string, args: Json, status: "ok" | "error" | "awaiting_approval", preview: string | null) {
    const call = { tool, args, status, resultPreview: preview ? preview.slice(0, 200) : null };
    this.trace.toolCalls.push(call);
    this.pendingToolCalls.push(call);
  }

  private async onFunctionCall(f: Json) {
    const id = String(f.id ?? "");
    const name = String(f.name ?? "");
    const args = parseArgs(f.arguments);
    if (!id || !name) return;
    if (f.client_side === false) return; // Deepgram handles its own built-ins.
    this.send({ type: "tool", id, name, label: TOOL_LABELS[name] ?? name, status: "running" });
    let content: string;
    let ok = true;
    try {
      content = await this.trace.step(`tool:${name}`, TOOL_LABELS[name] ?? name, () => this.runFunction(name, args));
    } catch (err) {
      ok = false;
      const msg = err instanceof Error ? err.message : String(err);
      this.recordToolCall(name, args, "error", msg);
      content = JSON.stringify({ error: msg.slice(0, 300) });
    }
    this.send({ type: "tool", id, name, label: TOOL_LABELS[name] ?? name, status: ok ? "done" : "error" });
    this.respond(id, name, content);
  }

  private async runFunction(name: string, args: Json): Promise<string> {
    const ctx = { patientId: this.user.id, actorId: this.user.id };
    if (name === "confirm_action" || name === "decline_action") {
      return this.decideByVoice(Number(args.actionId), name === "confirm_action" ? "approve" : "reject");
    }
    const tool = getTool(name);
    if (!tool || tool.audience !== "patient") throw new Error(`Unknown function ${name}`);

    if (name === "raise_emergency") {
      // One confirming question first, unless a deterministic red-flag rule already fired on this call.
      const ruleFired = this.redFlag?.urgency === "emergency";
      if (!ruleFired && args.patientConfirmed !== true) {
        this.recordToolCall(name, args, "error", "held: patient has not confirmed");
        return "Not raised yet. Ask the patient ONE short question to confirm they want the nearest hospitals alerted, then call raise_emergency again with patientConfirmed true. Remind them to call 108 if it is serious.";
      }
      const message = String(args.message ?? "").trim() || this.transcript.filter((l) => l.startsWith("Patient:")).slice(-2).join(" ");
      const raw = await executeTool(name, ctx, { message });
      const out = safeJson(raw) ?? {};
      this.recordToolCall(name, { message }, "ok", raw);
      if (typeof out.emergencyId === "number") {
        this.card({ kind: "emergency", emergencyId: out.emergencyId, status: String(out.status ?? "dispatching"), hospitalsContacted: Number(out.hospitalsContacted ?? 0) });
      }
      return raw;
    }

    if (tool.requiresApproval) return this.propose(tool.name, args);

    const raw = await executeTool(name, ctx, args);
    this.recordToolCall(name, args, "ok", raw);
    if (name === "find_nearby_hospitals") {
      const out = safeJson(raw);
      const hospitals = Array.isArray(out?.hospitals) ? (out!.hospitals as Json[]) : [];
      this.card({ kind: "hospitals", hospitals, locationSource: String(out?.locationSource ?? "none") });
      // The model only needs what it should say; phone numbers and links are on the cards.
      return JSON.stringify({
        shownOnScreen: true,
        hospitals: hospitals.map((h) => ({ organizationId: h.id, name: h.name, type: h.type, distanceKm: h.distanceKm, openNow: h.openNow, open24x7: h.open24x7 })),
      });
    }
    return raw.slice(0, 4000);
  }

  /** Approval-required tool: create a pending action (same table as chat approvals) and show its card. */
  private async propose(toolName: string, args: Json): Promise<string> {
    const tool = getTool(toolName)!;
    if (toolName === "request_appointment") {
      const when = new Date(String(args.startsAt ?? ""));
      if (Number.isNaN(when.getTime())) return JSON.stringify({ error: "startsAt must be an ISO date-time, e.g. 2026-12-01T10:30:00+05:30" });
      if (!Number.isFinite(Number(args.organizationId))) return JSON.stringify({ error: "organizationId is required; call find_nearby_hospitals first" });
    }
    let title = toolName;
    try {
      title = tool.title ? tool.title(args) : toolName;
    } catch {
      /* keep the tool name */
    }
    const [row] = await db
      .insert(agentActionsTable)
      .values({
        userId: this.user.id,
        conversationId: this.conversationId,
        tool: toolName,
        title,
        summary: "Suggested on your PulseLine call. Say yes or tap Approve.",
        args,
        risk: tool.risk,
      })
      .returning();
    let action: AgentActionRow = row!;
    if (this.autoApproveLow && tool.risk === "low") {
      action = await decideAgentAction(action.id, this.user.id, "approve");
      this.afterDecision(action, "auto-approved (low risk)");
      return JSON.stringify({ actionId: action.id, status: action.status, result: action.result, note: "Low-risk action was auto-approved by the clinic's settings. Tell the patient it is done." });
    }
    this.recordToolCall(toolName, args, "awaiting_approval", null);
    this.card({ kind: "action", action: toAction(action) });
    return JSON.stringify({ actionId: action.id, status: "awaiting_patient_approval", shownOnScreen: title, next: "NOT done yet. Tell the patient what you propose and ask if you should go ahead. On yes call confirm_action, on no decline_action, with this actionId." });
  }

  private async decideByVoice(actionId: number, decision: "approve" | "reject"): Promise<string> {
    if (!Number.isFinite(actionId)) return JSON.stringify({ error: "actionId is required" });
    const [row] = await db
      .select()
      .from(agentActionsTable)
      .where(and(eq(agentActionsTable.id, actionId), eq(agentActionsTable.userId, this.user.id)));
    if (!row) return JSON.stringify({ error: "No such action for this patient" });
    if (row.status !== "pending") return JSON.stringify({ actionId, status: row.status, result: row.result, note: "This was already decided (maybe tapped on screen)." });
    let action: AgentActionRow;
    try {
      action = await decideAgentAction(actionId, this.user.id, decision);
    } catch (err) {
      // Lost a race with a tap on the card: report the winner's outcome.
      const [now] = await db.select().from(agentActionsTable).where(eq(agentActionsTable.id, actionId));
      return JSON.stringify({ actionId, status: now?.status ?? "unknown", result: now?.result ?? null, note: `Not ${decision === "approve" ? "approved" : "declined"} by voice: ${err instanceof Error ? err.message : String(err)}` });
    }
    this.afterDecision(action, decision === "approve" ? "approved by voice" : "declined by voice");
    return JSON.stringify({ actionId, status: action.status, result: action.result });
  }

  /** Common follow-up after any decision: trace it, refresh the card, add result cards. */
  private afterDecision(action: AgentActionRow, how: string) {
    this.recordToolCall(action.tool, (action.args as Json) ?? {}, action.status === "failed" ? "error" : "ok", `${how}: ${action.result ?? action.status}`);
    this.card({ kind: "action", action: toAction(action) });
    if (action.status === "executed" && action.result) {
      const out = safeJson(action.result);
      if (out?.kind === "appointment" && out.appointment) this.card({ kind: "appointment", appointment: out.appointment });
    }
  }

  /** The patient tapped Approve / Not now on a card during the call (REST already ran it). */
  private async onActionTapped(actionId: number) {
    const [row] = await db
      .select()
      .from(agentActionsTable)
      .where(and(eq(agentActionsTable.id, actionId), eq(agentActionsTable.userId, this.user.id)))
      .orderBy(desc(agentActionsTable.id));
    if (!row || row.status === "pending") return;
    this.afterDecision(row, row.status === "rejected" ? "declined on screen" : "approved on screen");
    const verb = row.status === "rejected" ? "declined" : row.status === "failed" ? "approved but it failed" : "approved";
    this.inject(`(I ${verb} "${row.title}" on screen.${row.result && row.status !== "rejected" ? ` Result: ${row.result.slice(0, 200)}` : ""})`);
  }

  private inject(text: string) {
    this.injectQueue.push(text);
    this.flushInjections();
  }

  private flushInjections() {
    if (this.closed) return;
    const next = this.injectQueue.shift();
    if (!next) return;
    this.lastInjection = next;
    this.injected.add(next);
    this.toDeepgram({ type: "InjectUserMessage", content: next });
  }
}

export function activeCallCount() {
  return active.size;
}
