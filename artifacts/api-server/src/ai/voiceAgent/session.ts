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
import { ElevenLabsError, SCRIBE_REALTIME_MODEL, TTS_MODEL, currentVoiceName, scribeRealtimeUrl, speakable, ttsStream } from "../elevenlabs";
import { chatWithTools, GroqAbortedError, type FunctionTool, type ToolCall, type ToolChatMessage } from "../groq";
import { isClearCurrentEmergency, ruleTriage } from "../guardrails";
import { detectLanguage, languageName, replyLanguageInstruction, type ReplyLanguage } from "../language";
import { executeTool, getTool } from "../tools";
import { Trace } from "../tracer";
import { buildCallContext, functionTools, INPUT_SAMPLE_RATE, type CallContext } from "./settings";

/**
 * One live voice call: browser <-> this server <-> ElevenLabs + Groq.
 *
 *   mic PCM 16 kHz  -> ElevenLabs Scribe v2 Realtime (its VAD commit ends a turn)
 *   committed text  -> Groq tool-calling agent (patient tools, approvals, guardrails)
 *   reply text      -> ElevenLabs Flash v2.5 streamed as 24 kHz PCM -> browser
 *
 * A partial transcript while the agent is talking is a barge-in: the reply in
 * flight (LLM request and audio stream) is aborted and the browser is told to
 * stop playback. All keys stay on this server. Function calls run here as the
 * signed-in patient, and every call is saved as a conversation plus one traced
 * AI run (`voice_call_agent`).
 */
const MAX_CALL_MS = 20 * 60_000;
const KEEPALIVE_IDLE_MS = 5_000;
const MAX_AUDIO_FRAME = 64 * 1024;
const MAX_TOOL_ROUNDS = 5;
const MAX_STT_RECONNECTS = 3;
const HISTORY_LIMIT = 40;
/** 100 ms of 16 kHz silence: keeps the speech session alive while the patient is muted. */
const SILENCE = Buffer.alloc((INPUT_SAMPLE_RATE / 10) * 2);

/** Scribe message types that mean the session failed. */
const SCRIBE_ERRORS = new Set([
  "error",
  "auth_error",
  "quota_exceeded",
  "throttled",
  "unaccepted_terms",
  "rate_limited",
  "queue_overflow",
  "resource_exhausted",
  "session_time_limit_exceeded",
  "input_error",
  "invalid_request",
  "chunk_size_exceeded",
  "insufficient_audio_activity",
  "transcriber_error",
]);
/** Errors a reconnect won't fix. */
const SCRIBE_FATAL = new Set(["auth_error", "quota_exceeded", "unaccepted_terms", "invalid_request"]);

type Json = Record<string, unknown>;

/** A spoken word: a letter or digit followed by more letters, digits or combining marks (Devanagari matras). */
const SPOKEN_WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]/u;
/** How long a commit waits for its own language code before the turn starts anyway. */
const COMMIT_LANGUAGE_WAIT_MS = 250;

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

const SORRY: Record<ReplyLanguage, string> = {
  en: "Sorry, I missed that. Could you say it again?",
  hi: "माफ़ कीजिए, मैं समझ नहीं पाई। क्या आप फिर से बता सकते हैं?",
  hinglish: "Sorry, मैं समझ नहीं पाई। Please फिर से बताइए?",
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

/** One agent reply in flight. Aborting it stops the LLM request and the audio stream. */
type Reply = { abort: AbortController; heardAt: number; firstAudio: boolean };

export class CallSession {
  private stt: WebSocket | null = null;
  private sttReady = false;
  private sttReconnects = 0;
  private trace: Trace;
  private started = Date.now();
  private live = false;
  private closed = false;
  private conversationId: number | null;
  private titled = false;
  private lastAudioAt = 0;
  private keepAlive: ReturnType<typeof setInterval> | null = null;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingToolCalls: Json[] = [];
  private lastAssistantMessageId: number | null = null;
  /** Serialises DB writes (conversation row, then transcript lines) in arrival order. */
  private seq: Promise<void> = Promise.resolve();
  /** Serialises agent replies: a new turn starts only after the previous one settled. */
  private turns$: Promise<void> = Promise.resolve();
  private reply: Reply | null = null;
  private userSpeaking = false;
  private ctx: CallContext | null = null;
  private tools: FunctionTool[] = [];
  private history: ToolChatMessage[] = [];
  /** Safety notes for the next agent turn (from the deterministic red-flag rules). */
  private pendingNotes: string[] = [];
  private language: ReplyLanguage = "en";
  /** A committed utterance waiting (briefly) for Scribe's language code for that same utterance. */
  private pendingCommit: { text: string; at: number; timer: ReturnType<typeof setTimeout> } | null = null;
  private languagesSeen = new Set<ReplyLanguage>();
  private redFlag: TriageData | null = null;
  private firedRules = new Set<string>();
  private guardrails = true;
  private autoApproveLow = false;
  private thinkModel = "";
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

    const missing = !env.elevenlabsApiKey ? "ELEVENLABS_API_KEY" : !env.groqApiKey ? "GROQ_API_KEY" : null;
    if (missing) {
      const message = missing === "ELEVENLABS_API_KEY" ? "Voice key not set (ELEVENLABS_API_KEY)." : "AI key not set (GROQ_API_KEY).";
      this.send({ type: "error", code: "key_missing", message });
      this.closed = true;
      active.delete(this.user.id);
      this.client.close(4001, `${missing} not set`);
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

    const ctx = await this.trace.step("setup", "Prepare call (patient context, tools, voice)", () =>
      buildCallContext(this.user, { conversationId: this.conversationId }),
    );
    if (this.closed) return;
    if (!ctx.models.length) {
      this.fail("connect_failed", "No Groq model is available for voice right now. Please try again in a minute.");
      return;
    }
    this.ctx = ctx;
    this.tools = functionTools();
    this.history = [...ctx.history];
    this.language = ctx.language;
    this.thinkModel = `groq/${ctx.models[0]}`;
    this.trace.lastModel = this.thinkModel;

    const t0 = Date.now();
    try {
      await this.connectScribe();
    } catch (err) {
      this.fail("connect_failed", `Couldn't reach the voice service (${err instanceof Error ? err.message : String(err)}).`.slice(0, 220));
      return;
    }
    if (this.closed) return;
    this.ordered(() => this.onReady(Date.now() - t0));

    this.maxTimer = setTimeout(() => this.end("20 minute limit"), MAX_CALL_MS);
    this.keepAlive = setInterval(() => {
      if (this.sttReady && Date.now() - this.lastAudioAt > KEEPALIVE_IDLE_MS) this.sendAudio(SILENCE);
    }, 2_500);
  }

  private fail(code: string, message: string) {
    if (this.closed) return;
    this.trace.note("connect", "Connect to ElevenLabs Scribe", "error", message);
    this.send({ type: "error", code, message });
    void this.end(message, "error");
  }

  async end(reason: string, status?: "ok" | "error") {
    if (this.closed) return;
    this.closed = true;
    if (active.get(this.user.id) === this) active.delete(this.user.id);
    if (this.keepAlive) clearInterval(this.keepAlive);
    if (this.maxTimer) clearTimeout(this.maxTimer);
    this.reply?.abort.abort();
    if (this.pendingCommit) clearTimeout(this.pendingCommit.timer);
    this.pendingCommit = null;
    try {
      if (this.stt && this.stt.readyState <= WebSocket.OPEN) this.stt.close();
    } catch {
      /* already gone */
    }

    await this.seq;
    const seconds = Math.round((Date.now() - this.started) / 1000);
    if (this.latencies.length) {
      const avg = this.latencies.reduce((a, b) => a + b, 0) / this.latencies.length;
      this.trace.note("latency", "Voice reply latency (end of speech to first audio)", "ok", `avg ${avg.toFixed(2)}s over ${this.latencies.length} replies`);
    }
    if (this.languagesSeen.size) this.trace.note("language", "Languages on this call", "ok", [...this.languagesSeen].map(languageName).join(", "));
    this.trace.note("call", "Call ended", status === "error" ? "error" : "ok", `${reason} · ${seconds}s · ${this.turns.user} patient / ${this.turns.assistant} agent turns`);

    // A call that never connected and never spoke isn't worth a conversation, but still gets a trace.
    if (this.pendingToolCalls.length && this.lastAssistantMessageId) {
      await this.patchLastAssistant({ toolCalls: this.pendingToolCalls }).catch(() => undefined);
      this.pendingToolCalls = [];
    }
    const runId = await this.trace.finish({
      output: this.transcript.join("\n").slice(-6000) || "(no speech)",
      status: status ?? (this.live ? "ok" : "error"),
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

  private async onReady(connectMs: number) {
    if (this.closed) return;
    this.live = true;
    this.lastAudioAt = Date.now();
    this.trace.note(
      "connect",
      "Connected to ElevenLabs Scribe",
      "ok",
      `${connectMs}ms · listen ${SCRIBE_REALTIME_MODEL} · think ${this.thinkModel} · speak ${TTS_MODEL} (${currentVoiceName()}) · starts in ${languageName(this.language)}`,
    );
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
      voice: `ElevenLabs ${currentVoiceName()}`,
      keyMissing: [...this.trace.keyMissing],
    });
    const greeting = this.ctx!.greeting;
    this.enqueueTurn(async () => {
      const reply = this.beginReply(0);
      this.history.push({ role: "assistant", content: greeting });
      await this.say(greeting, reply);
      this.finishReply(reply);
    });
  }

  // ------------------------------------------------------------------ transport
  private send(event: Json) {
    if (this.client.readyState === WebSocket.OPEN) this.client.send(JSON.stringify(event));
  }

  private sendAudio(pcm: Buffer) {
    if (!this.sttReady || this.stt?.readyState !== WebSocket.OPEN) return;
    this.lastAudioAt = Date.now();
    this.stt.send(JSON.stringify({ message_type: "input_audio_chunk", audio_base_64: pcm.toString("base64"), commit: false, sample_rate: INPUT_SAMPLE_RATE }));
  }

  private onClient(data: RawData, isBinary: boolean) {
    if (this.closed) return;
    if (isBinary) {
      if (!this.live) return;
      const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
      if (buf.length === 0 || buf.length > MAX_AUDIO_FRAME || buf.length % 2 !== 0) return;
      this.sendAudio(buf);
      return;
    }
    const msg = safeJson(data.toString());
    if (!msg) return;
    if (msg.type === "end") void this.end("caller ended the call");
    else if (msg.type === "action_decided" && typeof msg.actionId === "number") void this.onActionTapped(msg.actionId);
    else if (msg.type === "ping") this.send({ type: "pong" });
  }

  // ------------------------------------------------------------------ listening (Scribe)
  /** Open a Scribe realtime session; resolves once it has started. */
  private connectScribe(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(scribeRealtimeUrl(INPUT_SAMPLE_RATE), { headers: { "xi-api-key": env.elevenlabsApiKey ?? "" } });
      this.stt = ws;
      this.sttReady = false;
      let started = false;
      const timer = setTimeout(() => {
        if (started) return;
        reject(new Error("no answer in 10 s"));
        ws.terminate();
      }, 10_000);

      ws.on("message", (data) => {
        const msg = safeJson(data.toString());
        if (!msg) return;
        const type = String(msg.message_type ?? "");
        if (type === "session_started") {
          started = true;
          clearTimeout(timer);
          if (this.stt === ws) this.sttReady = true;
          resolve();
          return;
        }
        if (SCRIBE_ERRORS.has(type)) {
          const detail = `${type}: ${String(msg.error ?? msg.message ?? "")}`.slice(0, 240);
          if (!started) {
            clearTimeout(timer);
            reject(new Error(detail));
            ws.terminate();
            return;
          }
          logger.warn({ detail }, "ElevenLabs Scribe error");
          this.trace.note("listen", "Speech-to-text error", "error", detail);
          if (SCRIBE_FATAL.has(type)) {
            this.send({ type: "notice", message: "The voice service stopped listening. Please call again in a moment." });
            void this.end(`voice service error (${type})`, "error");
          }
          return;
        }
        this.onScribe(type, msg);
      });
      ws.on("error", (err) => {
        if (!started) {
          clearTimeout(timer);
          reject(err);
        } else {
          logger.warn({ err: err.message }, "ElevenLabs Scribe socket error");
        }
      });
      ws.on("close", (code, reason) => {
        clearTimeout(timer);
        if (this.stt === ws) {
          this.stt = null;
          this.sttReady = false;
        }
        if (!started) {
          reject(new Error(reason.toString() || `closed (${code})`));
          return;
        }
        if (!this.closed) void this.reconnectScribe(code, reason.toString());
      });
    });
  }

  /** Scribe sessions can end on their own (time limit, idle audio); the call carries on with a fresh one. */
  private async reconnectScribe(code: number, reason: string) {
    if (this.closed) return;
    if (this.sttReconnects >= MAX_STT_RECONNECTS) {
      void this.end(`voice service closed (${reason || code})`, "error");
      return;
    }
    this.sttReconnects += 1;
    this.trace.note("listen", "Speech-to-text session reopened", "ok", `after ${reason || `code ${code}`}`);
    try {
      await this.connectScribe();
    } catch (err) {
      if (!this.closed) {
        this.send({ type: "notice", message: "Lost the connection to the voice service." });
        void this.end(`voice service unreachable (${err instanceof Error ? err.message : String(err)})`, "error");
      }
    }
  }

  private onScribe(type: string, msg: Json) {
    if (this.closed) return;
    switch (type) {
      case "partial_transcript": {
        const text = String(msg.text ?? "").trim();
        // Ignore empty keepalives and stray noises; a real word (Devanagari vowel signs included) means the patient is talking.
        if (!SPOKEN_WORD.test(text)) return;
        this.announceSpeech();
        break;
      }
      case "committed_transcript": {
        const text = String(msg.text ?? "").trim();
        this.flushCommit();
        if (!/[\p{L}\p{N}]/u.test(text)) {
          this.userSpeaking = false;
          return;
        }
        // Short words ("रुको", "stop") can commit with no partial first: stop playback now either way.
        this.announceSpeech();
        this.userSpeaking = false;
        // The language code for this utterance follows in its own message; wait a moment for it.
        this.pendingCommit = { text, at: Date.now(), timer: setTimeout(() => this.flushCommit(), COMMIT_LANGUAGE_WAIT_MS) };
        break;
      }
      case "committed_transcript_with_timestamps": {
        const code = typeof msg.language_code === "string" ? msg.language_code : null;
        this.flushCommit(code);
        break;
      }
      default:
        break;
    }
  }

  /** Tell the browser the patient is talking (it stops queued playback) and drop the reply in flight. */
  private announceSpeech() {
    if (!this.userSpeaking) {
      this.userSpeaking = true;
      this.send({ type: "user_speaking" });
    }
    this.bargeIn();
  }

  /** Start the turn for the waiting utterance, with the language code Scribe gave for it (if any). */
  private flushCommit(sttCode: string | null = null) {
    const pending = this.pendingCommit;
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pendingCommit = null;
    this.onPatientTurn(pending.text, sttCode, pending.at);
  }

  /** The patient started talking over the agent: drop the reply in flight. */
  private bargeIn() {
    if (!this.reply || this.reply.abort.signal.aborted) return;
    this.reply.abort.abort();
  }

  // ------------------------------------------------------------------ turns
  private onPatientTurn(text: string, sttCode: string | null, heardAt: number) {
    if (this.closed) return;
    this.bargeIn();
    this.language = detectLanguage(text, { sttCode, fallback: this.language });
    this.languagesSeen.add(this.language);
    this.turns.user += 1;
    this.send({ type: "transcript", role: "user", content: text, injected: false, behavior: "default" });
    this.transcript.push(`Patient: ${text}`);
    this.applyGuardrails(text);
    this.ordered(() => this.saveUser(text, false));
    this.send({ type: "state", state: "thinking" });
    this.enqueueTurn(() => this.respondTo(text, heardAt));
  }

  private enqueueTurn(fn: () => Promise<void>) {
    this.turns$ = this.turns$.then(async () => {
      if (this.closed) return;
      try {
        await fn();
      } catch (err) {
        logger.warn({ err: String(err) }, "Voice turn failed");
      }
    });
  }

  private beginReply(heardAt: number): Reply {
    const reply: Reply = { abort: new AbortController(), heardAt, firstAudio: false };
    this.reply = reply;
    return reply;
  }

  private finishReply(reply: Reply) {
    if (this.reply === reply) this.reply = null;
  }

  /** Keep the prompt bounded; never start the window on a tool result (it must follow its call). */
  private trimHistory() {
    if (this.history.length <= HISTORY_LIMIT) return;
    let cut = this.history.length - HISTORY_LIMIT;
    while (cut < this.history.length && this.history[cut]!.role !== "user") cut += 1;
    this.history = this.history.slice(cut);
  }

  /** One agent turn: think (with tools, up to a few rounds), then speak. */
  private async respondTo(text: string, heardAt: number) {
    const reply = this.beginReply(heardAt);
    this.history.push({ role: "user", content: text });
    for (const note of this.pendingNotes.splice(0)) this.history.push({ role: "system", content: note });
    this.trimHistory();
    // Messages produced by this turn join the history only once complete (a tool call needs its result).
    const produced: ToolChatMessage[] = [];
    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        if (reply.abort.signal.aborted) return;
        const out = await chatWithTools(
          this.trace,
          [{ role: "system", content: this.ctx!.systemPrompt }, ...this.history, ...produced, { role: "system", content: replyLanguageInstruction(this.language) }],
          this.tools,
          { purpose: "voice_turn", models: this.ctx!.models, signal: reply.abort.signal, waitOnRateLimitMs: 8_000 },
        );
        this.thinkModel = `groq/${out.model}`;
        this.trace.lastModel = this.thinkModel;
        if (reply.abort.signal.aborted) return;

        if (out.toolCalls.length) {
          const results: ToolChatMessage[] = [];
          // A short "let me check" said alongside the tool call is spoken while the tool runs.
          const saying = out.content ? this.say(out.content, reply) : Promise.resolve();
          for (const call of out.toolCalls) results.push({ role: "tool", tool_call_id: call.id, content: await this.onFunctionCall(call) });
          await saying;
          produced.push({ role: "assistant", content: out.content || null, tool_calls: out.toolCalls }, ...results);
          continue;
        }

        const final = out.content || SORRY[this.language];
        produced.push({ role: "assistant", content: final });
        await this.say(final, reply);
        return;
      }
      // Too many tool rounds: say so instead of looping.
      const stop = SORRY[this.language];
      produced.push({ role: "assistant", content: stop });
      await this.say(stop, reply);
    } catch (err) {
      if (err instanceof GroqAbortedError || reply.abort.signal.aborted) return;
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn({ err: msg }, "Voice turn failed");
      this.trace.note("think", "Voice turn failed", "error", msg.slice(0, 240));
      this.send({ type: "notice", message: "The voice agent hit a problem on that turn. Please say it again." });
      this.send({ type: "agent_audio_done" });
    } finally {
      this.history.push(...produced);
      this.finishReply(reply);
    }
  }

  /** Show, save and speak one agent sentence group. Stops the moment the patient barges in. */
  private async say(text: string, reply: Reply) {
    const clean = speakable(text);
    if (!clean || this.closed) return;
    this.turns.assistant += 1;
    this.transcript.push(`PulseLine: ${text}`);
    this.send({ type: "transcript", role: "assistant", content: text, injected: false, behavior: "default" });
    this.ordered(() => this.saveAssistant(text));
    if (reply.abort.signal.aborted) return;

    let carry: Buffer | null = null;
    try {
      const body = await ttsStream(clean, "pcm_24000", reply.abort.signal);
      for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
        if (reply.abort.signal.aborted || this.closed) break;
        let buf = Buffer.from(chunk);
        if (carry) {
          buf = Buffer.concat([carry, buf]);
          carry = null;
        }
        // 16-bit samples: never split one across frames.
        if (buf.length % 2) {
          carry = buf.subarray(buf.length - 1);
          buf = buf.subarray(0, buf.length - 1);
        }
        if (!buf.length) continue;
        if (!reply.firstAudio) {
          reply.firstAudio = true;
          this.send({ type: "state", state: "speaking" });
          if (reply.heardAt) this.latencies.push((Date.now() - reply.heardAt) / 1000);
        }
        if (this.client.readyState === WebSocket.OPEN) this.client.send(buf, { binary: true });
      }
    } catch (err) {
      if (reply.abort.signal.aborted || this.closed) return;
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn({ err: msg }, "ElevenLabs TTS failed");
      this.trace.note("speak", "Text-to-speech failed", "error", msg.slice(0, 240));
      const keyProblem = err instanceof ElevenLabsError && (err.status === 401 || /quota|credits/i.test(err.message));
      this.send({ type: "notice", message: keyProblem ? "The voice service rejected the request (key or credit). The reply is on screen." : "Couldn't speak that reply. It's on screen." });
    }
    if (!reply.abort.signal.aborted) this.send({ type: "agent_audio_done" });
  }

  // ------------------------------------------------------------------ transcript
  private async saveUser(text: string, injected: boolean) {
    if (!this.conversationId) return;
    if (!injected && !this.titled) {
      this.titled = true;
      this.trace.input = text;
      await db.update(conversationsTable).set({ title: `Call: ${text}`.slice(0, 60) }).where(eq(conversationsTable.id, this.conversationId));
    }
    const meta: Json = { call: true };
    if (injected) meta.injected = true;
    await db.insert(messagesTable).values({ conversationId: this.conversationId, role: "user", content: text, meta });
  }

  private async saveAssistant(text: string) {
    if (!this.conversationId) return;
    const meta: Json = { call: true };
    if (this.pendingToolCalls.length) {
      meta.toolCalls = this.pendingToolCalls;
      this.pendingToolCalls = [];
    }
    if (this.redFlag) meta.triage = this.redFlag;
    const [row] = await db
      .insert(messagesTable)
      .values({ conversationId: this.conversationId, role: "assistant", content: text, meta })
      .returning({ id: messagesTable.id });
    this.lastAssistantMessageId = row!.id;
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
      this.pendingNotes.push(
        `SAFETY NOTE: the patient mentioned "${hit.redFlags.join(", ")}" but it may be a question, a past event or negated. ` +
          "If they are describing something happening now, tell them to call 108 and ask ONE short question before raise_emergency (patientConfirmed true only on yes). Otherwise just answer.",
      );
      return;
    }
    this.firedRules.add(key);
    this.trace.note("guardrail", "Deterministic safety rules", "ok", `${hit.urgency}: ${hit.guardrail}`);
    this.send({ type: "card", card: { kind: "triage", triage: hit } satisfies CallCard });
    if (hit.urgency === "emergency") {
      if (!this.redFlag || this.redFlag.urgency !== "emergency") this.redFlag = hit;
      this.pendingNotes.push(
        `SAFETY RULE FIRED (${hit.redFlags.join(", ")}). The patient may be in an emergency. ` +
          `In your next reply tell them: "${hit.recommendedAction}" and call raise_emergency right away with their words as the message (do not ask a confirming question first), then tell them nearby hospitals are being alerted and the live status is on their screen.`,
      );
    } else {
      this.redFlag ??= hit;
      this.pendingNotes.push(`SAFETY RULE (${hit.urgency}): ${hit.redFlags.join(", ")}. Advise: ${hit.recommendedAction} Offer to find a nearby hospital or book a visit.`);
    }
  }

  // ------------------------------------------------------------------ functions
  private card(card: CallCard) {
    this.send({ type: "card", card });
  }

  private recordToolCall(tool: string, args: Json, status: "ok" | "error" | "awaiting_approval", preview: string | null) {
    const call = { tool, args, status, resultPreview: preview ? preview.slice(0, 200) : null };
    this.trace.toolCalls.push(call);
    this.pendingToolCalls.push(call);
  }

  private async onFunctionCall(call: ToolCall): Promise<string> {
    const id = call.id;
    const name = call.function?.name ?? "";
    const args = parseArgs(call.function?.arguments);
    if (!name) return JSON.stringify({ error: "missing function name" });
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
    return content;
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

  /** A tap on an action card is passed to the agent as a short note, after any reply in flight. */
  private inject(text: string) {
    this.send({ type: "transcript", role: "user", content: text, injected: true, behavior: "default" });
    this.transcript.push(`[screen]: ${text}`);
    this.ordered(() => this.saveUser(text, true));
    this.enqueueTurn(async () => {
      this.send({ type: "state", state: "thinking" });
      await this.respondTo(text, 0);
    });
  }
}

export function activeCallCount() {
  return active.size;
}
