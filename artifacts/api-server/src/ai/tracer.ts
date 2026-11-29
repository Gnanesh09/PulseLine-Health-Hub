import { aiRunsTable, db, llmCallsTable, type StepData, type ToolCallData } from "@workspace/db";
import { eq } from "drizzle-orm";
import { truncate } from "../lib/http";
import { logger } from "../lib/logger";

/**
 * A Trace records one agent run for AI observability: every graph step,
 * every LLM call (including rate-limited fallbacks), tool calls, tokens,
 * cost and latency. It is persisted to ai_runs + llm_calls.
 */
export class Trace {
  runId: number | null = null;
  steps: StepData[] = [];
  toolCalls: ToolCallData[] = [];
  inputTokens = 0;
  outputTokens = 0;
  costUsd = 0;
  fallbacks = 0;
  lastModel: string | null = null;
  degraded = false;
  keyMissing = new Set<string>();
  private started = Date.now();
  private pendingCalls: (typeof llmCallsTable.$inferInsert)[] = [];

  constructor(
    public agent: string,
    public trigger: string,
    public userId: number | null,
    public input: string,
  ) {}

  async step<T>(node: string, label: string, fn: () => Promise<T>): Promise<T> {
    const t0 = Date.now();
    const before = this.lastModel;
    try {
      const out = await fn();
      this.steps.push({
        node,
        label,
        status: "ok",
        durationMs: Date.now() - t0,
        model: this.lastModel !== before ? this.lastModel : null,
      });
      return out;
    } catch (err) {
      this.steps.push({
        node,
        label,
        status: "error",
        detail: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - t0,
      });
      throw err;
    }
  }

  note(node: string, label: string, status: "ok" | "skipped" | "error", detail?: string) {
    this.steps.push({ node, label, status, detail: detail ?? null, durationMs: 0 });
  }

  recordLlmCall(call: {
    model: string;
    purpose: string;
    status: "ok" | "rate_limited" | "error";
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    latencyMs: number;
    error?: string | null;
  }) {
    if (call.status === "ok") {
      this.inputTokens += call.inputTokens;
      this.outputTokens += call.outputTokens;
      this.costUsd += call.costUsd;
      this.lastModel = call.model;
    } else {
      this.fallbacks += 1;
    }
    this.pendingCalls.push({ ...call, error: call.error ?? null });
  }

  async finish(opts: { output: string; status?: "ok" | "error" | "degraded"; safetyFlag?: string | null }) {
    const status = opts.status ?? (this.degraded ? "degraded" : "ok");
    try {
      const [run] = await db
        .insert(aiRunsTable)
        .values({
          agent: this.agent,
          trigger: this.trigger,
          status,
          model: this.lastModel ?? (this.degraded ? "rules-engine" : "none"),
          fallbacks: this.fallbacks,
          inputTokens: this.inputTokens,
          outputTokens: this.outputTokens,
          costUsd: this.costUsd,
          latencyMs: Date.now() - this.started,
          userId: this.userId,
          safetyFlag: opts.safetyFlag ?? null,
          input: truncate(this.input, 4000),
          output: truncate(opts.output, 6000),
          steps: this.steps,
          toolCalls: this.toolCalls,
        })
        .returning({ id: aiRunsTable.id });
      this.runId = run!.id;
      if (this.pendingCalls.length) {
        await db.insert(llmCallsTable).values(this.pendingCalls.map((c) => ({ ...c, runId: run!.id })));
      }
    } catch (err) {
      logger.error({ err }, "Failed to persist AI trace");
    }
    return this.runId;
  }

  static async setEval(runId: number, score: number, evals: Record<string, unknown>) {
    await db.update(aiRunsTable).set({ evalScore: score, evals }).where(eq(aiRunsTable.id, runId));
  }
}
