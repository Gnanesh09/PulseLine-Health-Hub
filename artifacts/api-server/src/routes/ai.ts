import { Router, type IRouter } from "express";
import multer from "multer";
import { AiChatBody, DecideAgentActionBody } from "@workspace/api-zod";
import {
  agentActionsTable,
  agentTasksTable,
  conversationsTable,
  db,
  encountersTable,
  messagesTable,
  type UserRow,
} from "@workspace/db";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { env } from "../config/env";
import { HttpError, idParam, notFound, parseBody, queryString } from "../lib/http";
import { logger } from "../lib/logger";
import { currentUser, requireAnyUser } from "../middlewares/session";
import { getMode } from "../services/settings";
import { demoUserFor } from "../services/auth";
import { loadPatient, patientContextText } from "../services/patient";
import { toAction, toTask } from "../services/serializers";
import { createPendingAction, decideAgentAction } from "../services/agentActions";
import { getSettings } from "../services/settings";
import { runCareAgent } from "../ai/agents/careAgent";
import { runDoctorAgent } from "../ai/agents/clinicalAgents";
import { KeyMissingError } from "../ai/groq";
import { TOOLS } from "../ai/tools";
import { Trace } from "../ai/tracer";
import { speak, transcribe } from "../ai/voice";
import { detectLanguage, languageFromProfile, languageName, replyLanguageInstruction, type ReplyLanguage } from "../ai/language";
import { enqueue } from "../worker/queue";
import { iso } from "../lib/http";

const router: IRouter = Router();
const audioUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

type TurnInput = {
  message: string;
  conversationId?: number;
  encounterId?: number;
  voice: boolean;
  transcript?: string | null;
  /** Language the speech-to-text model heard, if this turn was spoken. */
  sttLanguage?: string | null;
};

/**
 * Doctors ask about an encounter's patient; everyone else talks to their own
 * care agent. In test mode an unauthenticated encounter question runs as the
 * demo org persona.
 */
async function actorFor(req: Parameters<typeof currentUser>[0], encounterId?: number): Promise<UserRow> {
  const user = currentUser(req);
  if (encounterId && !user.organizationId && (await getMode()) === "test" && req.isTestSession) {
    const demo = await demoUserFor("org");
    if (demo) return demo;
  }
  return user;
}

async function getOrCreateConversation(user: UserRow, input: TurnInput) {
  if (input.conversationId) {
    const [c] = await db
      .select()
      .from(conversationsTable)
      .where(and(eq(conversationsTable.id, input.conversationId), eq(conversationsTable.userId, user.id)));
    if (c) return c;
  }
  const [c] = await db
    .insert(conversationsTable)
    .values({
      userId: user.id,
      title: input.message.slice(0, 60),
      channel: input.encounterId ? "doctor" : input.voice ? "voice" : "text",
      encounterId: input.encounterId ?? null,
    })
    .returning();
  return c!;
}

async function runTurn(user: UserRow, input: TurnInput) {
  const settings = await getSettings();
  const conv = await getOrCreateConversation(user, input);
  const history = (
    await db.select().from(messagesTable).where(eq(messagesTable.conversationId, conv.id)).orderBy(desc(messagesTable.id)).limit(8)
  )
    .reverse()
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  await db.insert(messagesTable).values({ conversationId: conv.id, role: "user", content: input.message, meta: input.voice ? { voice: true } : {} });

  let reply = "";
  let lang: ReplyLanguage = "en";
  let suggestions: string[] = [];
  let triageResult = null as Awaited<ReturnType<typeof runCareAgent>>["triage"];
  let intent: string | null = null;
  let citations: { sourceType: string; sourceId: number; title: string; snippet: string | null; score: number | null }[] = [];
  const actions: ReturnType<typeof toAction>[] = [];
  let trace: Trace;

  if (input.encounterId) {
    if (!user.organizationId) throw new HttpError(403, "Only organization staff can ask about a visit");
    const [enc] = await db
      .select()
      .from(encountersTable)
      .where(and(eq(encountersTable.id, input.encounterId), eq(encountersTable.organizationId, user.organizationId)));
    if (!enc) throw notFound("Visit not found");
    trace = new Trace("doctor_assistant", input.voice ? "voice" : "chat", user.id, input.message);
    const ctx = await patientContextText(enc.patientId);
    lang = detectLanguage(input.message, { sttCode: input.sttLanguage });
    const out = await runDoctorAgent(trace, {
      question: input.message,
      patientId: enc.patientId,
      patientContext: ctx,
      brief: enc.brief ? JSON.stringify(enc.brief) : "",
      voice: input.voice,
      languageNote: replyLanguageInstruction(lang, { voice: input.voice }),
    });
    reply = out.answer;
    suggestions = out.suggestions;
    intent = "clinical_question";
    citations = out.passages.map((p) => ({ sourceType: p.sourceType, sourceId: p.sourceId, title: p.title, snippet: p.text.slice(0, 220), score: p.score }));
  } else {
    if (user.role !== "patient") throw new HttpError(403, "The care assistant is for patients");
    trace = new Trace("care_agent", input.voice ? "voice" : "chat", user.id, input.message);
    const [ctx, { profile }] = await Promise.all([patientContextText(user.id), loadPatient(user.id)]);
    // Per-turn language: the words themselves first, then what speech-to-text heard, then the profile language.
    lang = detectLanguage(input.message, { sttCode: input.sttLanguage, fallback: languageFromProfile(profile?.language) });
    trace.note("language", "Detect reply language", "ok", languageName(lang));
    const out = await runCareAgent(trace, {
      message: input.message,
      patientId: user.id,
      patientContext: ctx,
      history,
      useGuardrails: settings.triageGuardrails,
      voice: input.voice,
      languageNote: replyLanguageInstruction(lang, { voice: input.voice }),
    });
    reply = out.reply;
    suggestions = out.suggestions;
    triageResult = out.triage;
    intent = out.intent;
    citations = out.passages.map((p) => ({ sourceType: p.sourceType, sourceId: p.sourceId, title: p.title, snippet: p.text.slice(0, 220), score: p.score }));

    for (const p of out.proposed) {
      let action = await createPendingAction({ userId: user.id, conversationId: conv.id, tool: p.tool, title: p.title, summary: p.summary, args: p.args, risk: p.risk });
      if (settings.autoApproveLowRiskActions && p.risk === "low") {
        action = await decide(action.id, user.id, "approve");
      }
      actions.push(toAction(action));
    }
  }

  const runId = await trace.finish({ output: reply, safetyFlag: triageResult?.guardrail ?? null });
  if (runId) {
    await db
      .update(agentActionsTable)
      .set({ runId })
      .where(and(eq(agentActionsTable.conversationId, conv.id), isNull(agentActionsTable.runId)));
    if (env.groqApiKey && !trace.degraded) await enqueue("judge_run", { runId }, { type: "ai_run", id: runId }, 2000);
  }

  let audioBase64: string | null = null;
  let audioMime: string | null = null;
  if (input.voice) {
    try {
      const audio = await speak(reply, lang);
      audioBase64 = audio.audioBase64;
      audioMime = audio.mime;
    } catch (err) {
      if (err instanceof KeyMissingError) trace.keyMissing.add(err.envVar);
      else logger.warn({ err: String(err) }, "TTS failed");
    }
  }

  await db.insert(messagesTable).values({
    conversationId: conv.id,
    role: "assistant",
    content: reply,
    meta: { triage: triageResult, actionIds: actions.map((a) => a.id), suggestions, citations, runId, intent },
  });
  await db.update(conversationsTable).set({ updatedAt: new Date() }).where(eq(conversationsTable.id, conv.id));

  return {
    conversationId: conv.id,
    runId,
    transcript: input.transcript ?? null,
    reply,
    intent,
    triage: triageResult,
    actions,
    suggestions,
    steps: trace.steps,
    toolCalls: trace.toolCalls,
    citations,
    audioBase64,
    audioMime,
    model: trace.lastModel,
    keyMissing: [...trace.keyMissing],
  };
}

const decide = decideAgentAction;

router.post("/ai/chat", requireAnyUser("patient"), async (req, res): Promise<void> => {
  const body = parseBody(AiChatBody, req);
  const user = await actorFor(req, body.encounterId);
  res.json(
    await runTurn(user, {
      message: body.message.trim(),
      conversationId: body.conversationId,
      encounterId: body.encounterId,
      voice: body.mode === "voice",
    }),
  );
});

router.post("/ai/voice/turn", requireAnyUser("patient"), audioUpload.single("audio"), async (req, res): Promise<void> => {
  const file = req.file;
  if (!file) throw new HttpError(400, "No audio received");
  const body = req.body as { conversationId?: string; encounterId?: string; speak?: string };
  const encounterId = body.encounterId ? Number(body.encounterId) : undefined;
  const user = await actorFor(req, encounterId);
  let transcript: string;
  let sttLanguage: string | null = null;
  try {
    const heard = await transcribe(file.buffer, file.mimetype);
    transcript = heard.text;
    sttLanguage = heard.languageCode;
  } catch (err) {
    if (err instanceof KeyMissingError) {
      res.json({
        conversationId: 0,
        runId: null,
        transcript: null,
        reply: "Voice key not set (ELEVENLABS_API_KEY). You can type your question instead.",
        intent: null,
        triage: null,
        actions: [],
        suggestions: [],
        steps: [],
        toolCalls: [],
        citations: [],
        audioBase64: null,
        audioMime: null,
        model: null,
        keyMissing: ["ELEVENLABS_API_KEY"],
      });
      return;
    }
    throw err;
  }
  if (!transcript) throw new HttpError(422, "I couldn't hear anything — please try again closer to the mic.");
  const out = await runTurn(user, {
    message: transcript,
    conversationId: body.conversationId ? Number(body.conversationId) : undefined,
    encounterId,
    voice: body.speak !== "false",
    transcript,
    sttLanguage,
  });
  res.json(out);
});

router.get("/ai/conversations", requireAnyUser("patient"), async (req, res): Promise<void> => {
  const user = currentUser(req);
  const rows = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.userId, user.id))
    .orderBy(desc(conversationsTable.updatedAt))
    .limit(50);
  res.json(rows.map((c) => ({ id: c.id, title: c.title, channel: c.channel, encounterId: c.encounterId, updatedAt: iso(c.updatedAt)! })));
});

router.get("/ai/conversations/:id", requireAnyUser("patient"), async (req, res): Promise<void> => {
  const user = currentUser(req);
  const [c] = await db
    .select()
    .from(conversationsTable)
    .where(and(eq(conversationsTable.id, idParam(req)), eq(conversationsTable.userId, user.id)));
  if (!c) throw notFound("Conversation not found");
  const msgs = await db.select().from(messagesTable).where(eq(messagesTable.conversationId, c.id)).orderBy(asc(messagesTable.id));
  res.json({
    conversation: { id: c.id, title: c.title, channel: c.channel, encounterId: c.encounterId, updatedAt: iso(c.updatedAt)! },
    messages: msgs.map((m) => ({ id: m.id, role: m.role, content: m.content, meta: m.meta, createdAt: iso(m.createdAt)! })),
  });
});

router.get("/ai/actions", requireAnyUser("patient"), async (req, res): Promise<void> => {
  const user = currentUser(req);
  const status = queryString(req, "status");
  const conds = [eq(agentActionsTable.userId, user.id)];
  if (status) conds.push(eq(agentActionsTable.status, status));
  const rows = await db.select().from(agentActionsTable).where(and(...conds)).orderBy(desc(agentActionsTable.createdAt)).limit(100);
  res.json(rows.map(toAction));
});

router.post("/ai/actions/:id/decision", requireAnyUser("patient"), async (req, res): Promise<void> => {
  const user = currentUser(req);
  const body = parseBody(DecideAgentActionBody, req);
  res.json(toAction(await decide(idParam(req), user.id, body.decision)));
});

router.get("/ai/tasks/:id", requireAnyUser("patient"), async (req, res): Promise<void> => {
  const [t] = await db.select().from(agentTasksTable).where(eq(agentTasksTable.id, idParam(req)));
  if (!t) throw notFound("Task not found");
  res.json(toTask(t));
});

router.get("/ai/tools", (_req, res) => {
  res.json(
    TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      requiresApproval: t.requiresApproval,
      audience: t.audience,
      inputSchema: t.inputSchema,
    })),
  );
});

export default router;
