import { index, integer, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { usersTable } from "./identity";

/**
 * Real phone calls placed through Bolna (AI voice agent over the phone
 * network). One row per call; Bolna's execution id ties it to their logs.
 */
export const phoneCallsTable = pgTable(
  "phone_calls",
  {
    id: serial("id").primaryKey(),
    patientId: integer("patient_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    requestedBy: integer("requested_by").references(() => usersTable.id, { onDelete: "set null" }),
    /** Which Bolna account (1..3) placed the call. */
    keySlot: integer("key_slot"),
    agentId: text("agent_id"),
    executionId: text("execution_id"),
    /** Bolna status, or "pending" before Bolna accepted it / "failed" when we never placed it. */
    status: text("status").notNull().default("pending"),
    toPhone: text("to_phone").notNull(),
    purpose: text("purpose"),
    language: text("language").notNull().default("en"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    durationSec: integer("duration_sec"),
    costCents: integer("cost_cents"),
    transcript: text("transcript"),
    summary: text("summary"),
    extracted: jsonb("extracted").$type<Record<string, unknown> | null>(),
    recordingUrl: text("recording_url"),
    terminationReason: text("termination_reason"),
    error: text("error"),
    /** Hash of the short-lived token the Bolna agent uses for PulseLine tools on this call. */
    tokenHash: text("token_hash"),
    runId: integer("run_id"),
    /** Every key attempt for this call (slot, outcome) — shown to admins. */
    attempts: jsonb("attempts").$type<{ slot: number; ok: boolean; error?: string | null; at: string }[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("phone_calls_patient_idx").on(t.patientId, t.createdAt), index("phone_calls_exec_idx").on(t.executionId), index("phone_calls_status_idx").on(t.status)],
);

/** The PulseLine care agent provisioned in each Bolna account. */
export const bolnaAgentsTable = pgTable("bolna_agents", {
  slot: integer("slot").primaryKey(),
  /** Short hash of the API key, so swapping a key re-provisions the agent. */
  keyFingerprint: text("key_fingerprint").notNull(),
  agentId: text("agent_id"),
  configHash: text("config_hash"),
  /** Secret Bolna sends back on tool calls and webhooks for this agent. */
  secret: text("secret").notNull(),
  lastError: text("last_error"),
  walletCredits: text("wallet_credits"),
  concurrencyMax: integer("concurrency_max"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PhoneCallRow = typeof phoneCallsTable.$inferSelect;
export type BolnaAgentRow = typeof bolnaAgentsTable.$inferSelect;
