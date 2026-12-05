import { Router, type IRouter } from "express";
import {
  AdminUpdateUiConfigBody,
  DecideOrganizationBody,
  UpdateAdminSettingsBody,
} from "@workspace/api-zod";
import {
  agentTasksTable,
  aiRunsTable,
  db,
  evalCasesTable,
  evalRunsTable,
  llmCallsTable,
  organizationsTable,
  usersTable,
  type UiNavItemData,
  type UiSectionData,
} from "@workspace/db";
import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { env, serviceStatus } from "../config/env";
import { HttpError, idParam, iso, notFound, parseBody, queryString, truncate } from "../lib/http";
import { requireArea } from "../middlewares/session";
import { toOrganization, toTask, toUser } from "../services/serializers";
import { getSettings, updateSettings } from "../services/settings";
import { getUiConfig, saveUiConfig, SURFACES, type Surface } from "../services/uiConfig";
import { MODEL_CATALOG, modelInfo, VISION_POOL } from "../ai/models";
import { chatCapable, listGroqModels } from "../ai/groqModels";
import { getModelState } from "../ai/groq";
import { enqueue } from "../worker/queue";
import { bolnaAgentsTable, phoneCallsTable } from "@workspace/db";
import { slotState } from "../services/bolna/client";
import { ensureAgent, refreshAccountInfo } from "../services/bolna/agent";
import { callsPerSlot, phaseOf } from "../services/bolna/calls";

const router: IRouter = Router();
router.use("/admin", requireArea("admin"));

const num = (v: unknown) => Number(v ?? 0);

router.get("/admin/overview", async (_req, res): Promise<void> => {
  const since = new Date(Date.now() - 86400_000).toISOString();
  const r = (
    await db.execute(sql`
    select
      (select count(*) from users where role = 'patient')::int as patients,
      (select count(*) from organizations where status = 'approved')::int as organizations,
      (select count(*) from organizations where status = 'pending')::int as pending,
      (select count(*) from users where role in ('org_admin','org_staff'))::int as staff,
      (select count(*) from records)::int as records,
      (select count(*) from encounters)::int as encounters,
      (select count(*) from care_requests)::int as care_requests,
      (select count(*) from ai_runs where created_at >= ${since})::int as runs,
      (select coalesce(sum(cost_usd),0) from ai_runs where created_at >= ${since})::float as cost
  `)
  ).rows[0] as Record<string, unknown>;
  res.json({
    mode: (await getSettings()).mode,
    patients: num(r.patients),
    organizations: num(r.organizations),
    pendingOrganizations: num(r.pending),
    staff: num(r.staff),
    records: num(r.records),
    encounters: num(r.encounters),
    careRequests: num(r.care_requests),
    aiRuns24h: num(r.runs),
    aiCost24hUsd: num(r.cost),
    services: serviceStatus(),
  });
});

// ---------- organizations ----------
router.get("/admin/organizations", async (req, res): Promise<void> => {
  const status = queryString(req, "status");
  const rows = await db
    .select({ o: organizationsTable, staff: sql<number>`(select count(*) from users u where u.organization_id = ${organizationsTable.id})::int` })
    .from(organizationsTable)
    .where(status ? eq(organizationsTable.status, status) : undefined)
    .orderBy(sql`case ${organizationsTable.status} when 'pending' then 0 when 'approved' then 1 else 2 end`, desc(organizationsTable.createdAt));
  res.json(rows.map((r) => toOrganization(r.o, r.staff)));
});

router.post("/admin/organizations/:id/decision", async (req, res): Promise<void> => {
  const body = parseBody(DecideOrganizationBody, req);
  const [org] = await db
    .update(organizationsTable)
    .set({ status: body.decision === "approve" ? "approved" : "rejected", reviewNote: body.note?.trim() || null, reviewedAt: new Date() })
    .where(eq(organizationsTable.id, idParam(req)))
    .returning();
  if (!org) throw notFound("Organization not found");
  const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(usersTable).where(eq(usersTable.organizationId, org.id));
  res.json(toOrganization(org, c?.n ?? 0));
});

router.get("/admin/users", async (_req, res): Promise<void> => {
  const rows = await db
    .select({ u: usersTable, org: organizationsTable.name })
    .from(usersTable)
    .leftJoin(organizationsTable, eq(organizationsTable.id, usersTable.organizationId))
    .orderBy(desc(usersTable.createdAt))
    .limit(500);
  res.json(rows.map((r) => toUser(r.u, { organizationName: r.org })));
});

// ---------- settings ----------
async function settingsDto() {
  const s = await getSettings();
  return { ...s, adminPasswordConfigured: !!env.adminPassword };
}

router.get("/admin/settings", async (_req, res): Promise<void> => {
  res.json(await settingsDto());
});

router.put("/admin/settings", async (req, res): Promise<void> => {
  const body = parseBody(UpdateAdminSettingsBody, req);
  if (body.mode === "production" && !env.adminPassword) {
    throw new HttpError(
      400,
      "Can't switch to production: PULSELINE_ADMIN_PASSWORD is not set, so nobody could sign in to this console afterwards.",
    );
  }
  const known = new Set(MODEL_CATALOG.filter((m) => m.tier !== "vision").map((m) => m.id));
  if (body.modelPool) {
    const pool = body.modelPool.filter((m) => known.has(m));
    if (!pool.length) throw new HttpError(400, "Keep at least one text model in the pool");
    body.modelPool = pool;
  }
  const pool = body.modelPool ?? (await getSettings()).modelPool;
  if (body.primaryModel && !pool.includes(body.primaryModel)) throw new HttpError(400, "The primary model must be in the pool");
  if (body.nudgeResurfaceHours !== undefined && (body.nudgeResurfaceHours < 1 || body.nudgeResurfaceHours > 72)) {
    throw new HttpError(400, "Resurface hours must be between 1 and 72");
  }
  await updateSettings(body);
  res.json(await settingsDto());
});

// ---------- server-driven UI ----------
router.get("/admin/ui-configs", async (_req, res): Promise<void> => {
  res.json(await Promise.all(SURFACES.map((s) => getUiConfig(s))));
});

router.put("/admin/ui-configs/:surface", async (req, res): Promise<void> => {
  const surface = String(req.params.surface) as Surface;
  if (!SURFACES.includes(surface)) throw new HttpError(400, "Unknown surface");
  const body = parseBody(AdminUpdateUiConfigBody, req);
  res.json(
    await saveUiConfig(surface, {
      sections: body.sections as UiSectionData[],
      navItems: body.navItems as UiNavItemData[],
      flags: body.flags,
    }),
  );
});

// ---------- AI observability ----------
router.get("/admin/ai/metrics", async (req, res): Promise<void> => {
  const days = Math.min(Math.max(Number(queryString(req, "days") ?? 7) || 7, 1), 90);
  const since = new Date(Date.now() - days * 86400_000);
  const sinceIso = since.toISOString();
  const totals = (
    await db.execute(sql`
    select count(*)::int as runs,
      coalesce(sum(cost_usd),0)::float as cost,
      coalesce(sum(input_tokens + output_tokens),0)::int as tokens,
      coalesce(avg(latency_ms),0)::int as avg_latency,
      coalesce(percentile_cont(0.95) within group (order by latency_ms),0)::int as p95,
      coalesce(avg(case when status = 'error' then 1.0 else 0 end),0)::float as error_rate,
      avg(eval_score)::float as eval,
      count(*) filter (where safety_flag is not null)::int as emergencies
    from ai_runs where created_at >= ${sinceIso}
  `)
  ).rows[0] as Record<string, unknown>;
  const [rl] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(llmCallsTable)
    .where(and(gte(llmCallsTable.createdAt, since), sql`${llmCallsTable.status} <> 'ok'`));
  const series = (
    await db.execute(sql`
    select to_char(d, 'YYYY-MM-DD') as date,
      count(r.id)::int as runs,
      coalesce(sum(r.cost_usd),0)::float as cost,
      count(r.id) filter (where r.status = 'error')::int as errors,
      coalesce(avg(r.latency_ms),0)::int as latency
    from generate_series(date_trunc('day', ${sinceIso}::timestamptz), date_trunc('day', now()), interval '1 day') d
    left join ai_runs r on date_trunc('day', r.created_at) = d
    group by d order by d
  `)
  ).rows as Record<string, unknown>[];
  const breakdown = async (col: "agent" | "model") =>
    (
      (
        await db.execute(sql`
      select ${sql.raw(col)} as key, count(*)::int as runs, coalesce(sum(cost_usd),0)::float as cost,
        coalesce(avg(latency_ms),0)::int as latency, avg(case when status = 'error' then 1.0 else 0 end)::float as err,
        avg(eval_score)::float as eval
      from ai_runs where created_at >= ${sinceIso} group by 1 order by 2 desc
    `)
      ).rows as Record<string, unknown>[]
    ).map((r) => ({
      key: String(r.key),
      runs: num(r.runs),
      costUsd: num(r.cost),
      avgLatencyMs: num(r.latency),
      errorRate: num(r.err),
      avgEvalScore: r.eval === null ? null : num(r.eval),
    }));

  res.json({
    totalRuns: num(totals.runs),
    totalCostUsd: num(totals.cost),
    totalTokens: num(totals.tokens),
    avgLatencyMs: num(totals.avg_latency),
    p95LatencyMs: num(totals.p95),
    errorRate: num(totals.error_rate),
    rateLimitFallbacks: rl?.n ?? 0,
    avgEvalScore: totals.eval === null ? null : num(totals.eval),
    emergencyEscalations: num(totals.emergencies),
    series: series.map((s) => ({ date: String(s.date), runs: num(s.runs), costUsd: num(s.cost), errors: num(s.errors), avgLatencyMs: num(s.latency) })),
    byAgent: await breakdown("agent"),
    byModel: await breakdown("model"),
  });
});

router.get("/admin/ai/runs", async (req, res): Promise<void> => {
  const agent = queryString(req, "agent");
  const status = queryString(req, "status");
  const limit = Math.min(Number(queryString(req, "limit") ?? 50) || 50, 200);
  const conds = [];
  if (agent) conds.push(eq(aiRunsTable.agent, agent));
  if (status) conds.push(eq(aiRunsTable.status, status));
  const rows = await db
    .select({ r: aiRunsTable, userName: usersTable.name })
    .from(aiRunsTable)
    .leftJoin(usersTable, eq(usersTable.id, aiRunsTable.userId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(aiRunsTable.createdAt))
    .limit(limit);
  res.json(rows.map((x) => runDto(x.r, x.userName)));
});

function runDto(r: typeof aiRunsTable.$inferSelect, userName: string | null) {
  return {
    id: r.id,
    agent: r.agent,
    trigger: r.trigger,
    status: r.status,
    model: r.model,
    fallbacks: r.fallbacks,
    inputTokens: r.inputTokens,
    outputTokens: r.outputTokens,
    costUsd: r.costUsd,
    latencyMs: r.latencyMs,
    userId: r.userId,
    userName,
    evalScore: r.evalScore,
    safetyFlag: r.safetyFlag,
    inputPreview: truncate(r.input, 160),
    outputPreview: truncate(r.output, 200),
    createdAt: iso(r.createdAt)!,
  };
}

router.get("/admin/ai/runs/:id", async (req, res): Promise<void> => {
  const [row] = await db
    .select({ r: aiRunsTable, userName: usersTable.name })
    .from(aiRunsTable)
    .leftJoin(usersTable, eq(usersTable.id, aiRunsTable.userId))
    .where(eq(aiRunsTable.id, idParam(req)));
  if (!row) throw notFound("Run not found");
  const calls = await db.select().from(llmCallsTable).where(eq(llmCallsTable.runId, row.r.id)).orderBy(asc(llmCallsTable.id));
  res.json({
    run: runDto(row.r, row.userName),
    input: row.r.input,
    output: row.r.output,
    steps: row.r.steps,
    llmCalls: calls.map((c) => ({ ...c, createdAt: iso(c.createdAt)! })),
    toolCalls: row.r.toolCalls,
    evals: row.r.evals,
  });
});

router.get("/admin/ai/models", async (_req, res): Promise<void> => {
  const settings = await getSettings();
  const since = new Date(Date.now() - 86400_000);
  const stats = await db
    .select({
      model: llmCallsTable.model,
      calls: sql<number>`count(*)::int`,
      limited: sql<number>`count(*) filter (where ${llmCallsTable.status} = 'rate_limited')::int`,
    })
    .from(llmCallsTable)
    .where(gte(llmCallsTable.createdAt, since))
    .groupBy(llmCallsTable.model);
  const byModel = new Map(stats.map((s) => [s.model, s]));
  const now = Date.now();
  // Live Groq list: catalogue models the key can't use are flagged, and new
  // chat models Groq has added show up automatically (as fallbacks).
  const live = await listGroqModels();
  const liveIds = live ? new Set(live.map((m) => m.id)) : null;
  const discovered = live
    ? chatCapable(live)
        .filter((id) => !MODEL_CATALOG.some((m) => m.id === id))
        .map((id) => modelInfo(id))
    : [];
  res.json(
    [...MODEL_CATALOG, ...discovered].map((m) => {
      const st = getModelState(m.id);
      const onAccount = !liveIds || liveIds.has(m.id);
      return {
        id: m.id,
        tier: m.tier,
        available: !!env.groqApiKey && onAccount && st.cooldownUntil <= now,
        inPool: m.tier === "vision" || (m.vision && !settings.modelPool.includes(m.id))
          ? VISION_POOL.includes(m.id)
          : settings.modelPool.includes(m.id) || !MODEL_CATALOG.includes(m),
        cooldownUntil: st.cooldownUntil > now ? new Date(st.cooldownUntil).toISOString() : null,
        lastError: !env.groqApiKey
          ? "GROQ_API_KEY not set"
          : !onAccount
            ? "Not available on this Groq key"
            : st.lastError,
        calls24h: byModel.get(m.id)?.calls ?? 0,
        rateLimited24h: byModel.get(m.id)?.limited ?? 0,
        inputPricePerM: m.inputPricePerM,
        outputPricePerM: m.outputPricePerM,
      };
    }),
  );
});

router.get("/admin/ai/tasks", async (_req, res): Promise<void> => {
  const rows = await db.select().from(agentTasksTable).orderBy(desc(agentTasksTable.createdAt)).limit(100);
  res.json(rows.map(toTask));
});

// ---------- evals ----------
const evalDto = (e: typeof evalRunsTable.$inferSelect) => ({
  id: e.id,
  status: e.status,
  suite: e.suite,
  totalCases: e.totalCases,
  passedCases: e.passedCases,
  avgScore: e.avgScore,
  safetyPassRate: e.safetyPassRate,
  costUsd: e.costUsd,
  createdAt: iso(e.createdAt)!,
  finishedAt: iso(e.finishedAt),
});

router.get("/admin/evals", async (_req, res): Promise<void> => {
  const rows = await db.select().from(evalRunsTable).orderBy(desc(evalRunsTable.createdAt)).limit(50);
  res.json(rows.map(evalDto));
});

router.post("/admin/evals", async (_req, res): Promise<void> => {
  const [running] = await db.select({ id: evalRunsTable.id }).from(evalRunsTable).where(sql`${evalRunsTable.status} in ('queued','running')`);
  if (running) throw new HttpError(409, "An eval run is already in progress");
  const [row] = await db.insert(evalRunsTable).values({ status: "queued" }).returning();
  await enqueue("eval_run", { evalRunId: row!.id }, { type: "eval_run", id: row!.id });
  res.status(202).json(evalDto(row!));
});

router.get("/admin/evals/:id", async (req, res): Promise<void> => {
  const [run] = await db.select().from(evalRunsTable).where(eq(evalRunsTable.id, idParam(req)));
  if (!run) throw notFound("Eval run not found");
  const cases = await db.select().from(evalCasesTable).where(eq(evalCasesTable.evalRunId, run.id)).orderBy(asc(evalCasesTable.id));
  res.json({ run: evalDto(run), cases });
});

// ---------- Bolna phone calls ----------
async function bolnaStatus() {
  const agents = await db.select().from(bolnaAgentsTable);
  const perSlot = await callsPerSlot();
  const configured = new Set(env.bolnaKeys.map((k) => k.slot));
  const recent = await db
    .select({ c: phoneCallsTable, name: usersTable.name })
    .from(phoneCallsTable)
    .leftJoin(usersTable, eq(usersTable.id, phoneCallsTable.patientId))
    .orderBy(desc(phoneCallsTable.createdAt))
    .limit(15);
  return {
    enabled: configured.size > 0,
    toolsEnabled: !!env.publicUrl,
    publicUrl: env.publicUrl ?? null,
    accounts: [1, 2, 3].map((slot) => {
      const a = agents.find((r) => r.slot === slot);
      const st = slotState(slot);
      const cooling = st.cooldownUntil > Date.now();
      return {
        slot,
        configured: configured.has(slot),
        agentId: configured.has(slot) ? (a?.agentId ?? null) : null,
        wallet: a?.walletCredits != null ? Number(a.walletCredits) : null,
        concurrencyMax: a?.concurrencyMax ?? null,
        coolingDown: cooling,
        cooldownUntil: cooling ? new Date(st.cooldownUntil).toISOString() : null,
        lastError: st.lastError ?? a?.lastError ?? null,
        lastOkAt: st.lastOkAt ? new Date(st.lastOkAt).toISOString() : null,
        callsToday: perSlot.get(slot) ?? 0,
      };
    }),
    recentCalls: recent.map(({ c, name }) => ({
      id: c.id,
      patientName: name ?? "Patient",
      status: c.status,
      phase: phaseOf(c.status),
      account: c.keySlot,
      durationSec: c.durationSec,
      createdAt: iso(c.createdAt)!,
      error: c.error,
    })),
  };
}

router.get("/admin/bolna", async (_req, res): Promise<void> => {
  res.json(await bolnaStatus());
});

router.post("/admin/bolna/sync", async (req, res): Promise<void> => {
  for (const { slot } of env.bolnaKeys) {
    try {
      await ensureAgent(slot, true);
      await refreshAccountInfo(slot);
    } catch (err) {
      req.log.warn({ slot, err: String(err) }, "Bolna sync failed for account");
    }
  }
  res.json(await bolnaStatus());
});

export default router;
