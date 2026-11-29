import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { encountersTable } from "./care";
import { usersTable } from "./identity";

export type StepData = {
  node: string;
  label: string;
  status: string;
  detail?: string | null;
  durationMs?: number;
  model?: string | null;
};

export type ToolCallData = {
  tool: string;
  args?: Record<string, unknown>;
  status: string;
  resultPreview?: string | null;
};

export const conversationsTable = pgTable(
  "conversations",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    channel: text("channel").notNull().default("text"), // text | voice | doctor
    encounterId: integer("encounter_id").references(() => encountersTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("conversations_user_idx").on(t.userId)],
);

export const messagesTable = pgTable(
  "messages",
  {
    id: serial("id").primaryKey(),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversationsTable.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    content: text("content").notNull(),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("messages_conversation_idx").on(t.conversationId)],
);

/** Write actions proposed by an agent; they wait for human approval. */
export const agentActionsTable = pgTable(
  "agent_actions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    conversationId: integer("conversation_id").references(() => conversationsTable.id, { onDelete: "set null" }),
    runId: integer("run_id"),
    tool: text("tool").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    args: jsonb("args").$type<Record<string, unknown>>().notNull().default({}),
    risk: text("risk").notNull().default("low"),
    status: text("status").notNull().default("pending"),
    result: text("result"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [index("agent_actions_user_idx").on(t.userId, t.status)],
);

/** Durable background queue (worker uses FOR UPDATE SKIP LOCKED). */
export const agentTasksTable = pgTable(
  "agent_tasks",
  {
    id: serial("id").primaryKey(),
    type: text("type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    runAfter: timestamp("run_after", { withTimezone: true }).notNull().defaultNow(),
    error: text("error"),
    refType: text("ref_type"),
    refId: integer("ref_id"),
    runId: integer("run_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("agent_tasks_status_idx").on(t.status, t.runAfter)],
);

/** One agent execution (a LangGraph run) — the unit of AI observability. */
export const aiRunsTable = pgTable(
  "ai_runs",
  {
    id: serial("id").primaryKey(),
    agent: text("agent").notNull(),
    trigger: text("trigger"),
    status: text("status").notNull().default("ok"), // ok | error | degraded
    model: text("model").notNull().default("none"),
    fallbacks: integer("fallbacks").notNull().default(0),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costUsd: real("cost_usd").notNull().default(0),
    latencyMs: integer("latency_ms").notNull().default(0),
    userId: integer("user_id").references(() => usersTable.id, { onDelete: "set null" }),
    evalScore: real("eval_score"),
    safetyFlag: text("safety_flag"),
    input: text("input"),
    output: text("output"),
    steps: jsonb("steps").$type<StepData[]>().notNull().default([]),
    toolCalls: jsonb("tool_calls").$type<ToolCallData[]>().notNull().default([]),
    evals: jsonb("evals").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ai_runs_created_idx").on(t.createdAt), index("ai_runs_agent_idx").on(t.agent)],
);

export const llmCallsTable = pgTable(
  "llm_calls",
  {
    id: serial("id").primaryKey(),
    runId: integer("run_id").references(() => aiRunsTable.id, { onDelete: "cascade" }),
    model: text("model").notNull(),
    purpose: text("purpose").notNull(),
    status: text("status").notNull(), // ok | rate_limited | error
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costUsd: real("cost_usd").notNull().default(0),
    latencyMs: integer("latency_ms").notNull().default(0),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("llm_calls_run_idx").on(t.runId), index("llm_calls_created_idx").on(t.createdAt)],
);

export const evalRunsTable = pgTable("eval_runs", {
  id: serial("id").primaryKey(),
  suite: text("suite").notNull().default("golden-v1"),
  status: text("status").notNull().default("queued"),
  totalCases: integer("total_cases").notNull().default(0),
  passedCases: integer("passed_cases").notNull().default(0),
  avgScore: real("avg_score"),
  safetyPassRate: real("safety_pass_rate"),
  costUsd: real("cost_usd"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const evalCasesTable = pgTable(
  "eval_cases",
  {
    id: serial("id").primaryKey(),
    evalRunId: integer("eval_run_id")
      .notNull()
      .references(() => evalRunsTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: text("category").notNull(),
    input: text("input").notNull(),
    expected: text("expected").notNull(),
    actual: text("actual"),
    passed: boolean("passed").notNull().default(false),
    score: real("score").notNull().default(0),
    judgeNotes: text("judge_notes"),
  },
  (t) => [index("eval_cases_run_idx").on(t.evalRunId)],
);

export type AiRunRow = typeof aiRunsTable.$inferSelect;
export type AgentTaskRow = typeof agentTasksTable.$inferSelect;
export type AgentActionRow = typeof agentActionsTable.$inferSelect;
export type ConversationRow = typeof conversationsTable.$inferSelect;
