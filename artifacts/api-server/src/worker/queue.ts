import { agentTasksTable, db } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { env } from "../config/env";
import { logger } from "../lib/logger";

/**
 * Durable async agent tasks backed by Postgres.
 *
 * Long-running AI work (OCR + record analysis, doctor briefs, eval suites,
 * LLM-as-judge scoring) is queued here and picked up by workers using
 * `FOR UPDATE SKIP LOCKED`, so several API replicas can share the queue
 * safely. Failed tasks retry with exponential backoff.
 */
export type TaskType = "record_analyze" | "encounter_summary" | "eval_run" | "judge_run";

export type TaskHandler = (payload: Record<string, unknown>, taskId: number) => Promise<{ runId?: number | null } | void>;

const handlers = new Map<TaskType, TaskHandler>();

export function registerHandler(type: TaskType, handler: TaskHandler) {
  handlers.set(type, handler);
}

export async function enqueue(
  type: TaskType,
  payload: Record<string, unknown>,
  ref?: { type: string; id: number },
  delayMs = 0,
): Promise<number> {
  const [row] = await db
    .insert(agentTasksTable)
    .values({
      type,
      payload,
      refType: ref?.type ?? null,
      refId: ref?.id ?? null,
      runAfter: new Date(Date.now() + delayMs),
    })
    .returning({ id: agentTasksTable.id });
  kick();
  return row!.id;
}

type Claimed = { id: number; type: TaskType; payload: Record<string, unknown>; attempts: number; max_attempts: number };

async function claim(): Promise<Claimed | null> {
  const res = await db.execute(sql`
    update agent_tasks set status = 'running', attempts = attempts + 1, started_at = now()
    where id = (
      select id from agent_tasks
      where status = 'queued' and run_after <= now()
      order by run_after asc, id asc
      for update skip locked
      limit 1
    )
    returning id, type, payload, attempts, max_attempts
  `);
  const row = (res.rows?.[0] ?? null) as Claimed | null;
  return row;
}

async function runOne(): Promise<boolean> {
  const task = await claim();
  if (!task) return false;
  const handler = handlers.get(task.type);
  try {
    if (!handler) throw new Error(`No handler for task type ${task.type}`);
    const out = await handler(task.payload, task.id);
    await db
      .update(agentTasksTable)
      .set({ status: "succeeded", finishedAt: new Date(), error: null, runId: out && out.runId ? out.runId : null })
      .where(eq(agentTasksTable.id, task.id));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const retry = task.attempts < task.max_attempts;
    logger.warn({ taskId: task.id, type: task.type, err: msg, retry }, "Agent task failed");
    await db
      .update(agentTasksTable)
      .set({
        status: retry ? "queued" : "failed",
        error: msg.slice(0, 1000),
        runAfter: new Date(Date.now() + 2 ** task.attempts * 5000),
        finishedAt: retry ? null : new Date(),
      })
      .where(eq(agentTasksTable.id, task.id));
  }
  return true;
}

let running = false;
let timer: NodeJS.Timeout | null = null;
const CONCURRENCY = 2;

async function drain() {
  if (running) return;
  running = true;
  try {
    // Process up to CONCURRENCY tasks in parallel until the queue is empty.
    let more = true;
    while (more) {
      const results = await Promise.all(Array.from({ length: CONCURRENCY }, () => runOne()));
      more = results.some(Boolean);
    }
  } catch (err) {
    logger.error({ err }, "Worker loop error");
  } finally {
    running = false;
  }
}

/** Wake the worker immediately (called after enqueue). */
export function kick() {
  if (!env.workerEnabled) return;
  setImmediate(() => void drain());
}

export async function startWorker() {
  if (!env.workerEnabled) {
    logger.info("Background worker disabled (WORKER_ENABLED=false)");
    return;
  }
  // Recover tasks that were running when the process died.
  await db.execute(sql`update agent_tasks set status = 'queued' where status = 'running' and started_at < now() - interval '5 minutes'`);
  timer = setInterval(() => void drain(), 3000);
  timer.unref();
  logger.info("Background agent worker started");
}
