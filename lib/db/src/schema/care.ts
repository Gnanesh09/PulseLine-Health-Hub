import { index, integer, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { organizationsTable, usersTable } from "./identity";

export type TriageData = {
  urgency: "emergency" | "urgent" | "routine" | "self_care";
  rationale: string;
  redFlags: string[];
  recommendedAction: string;
  specialty?: string | null;
  confidence: number;
  guardrail?: string | null;
};

export type PatientBriefData = {
  headline: string;
  keyPoints: string[];
  risks: string[];
  currentMedications: string[];
  recentFindings: string[];
  questionsToAsk: string[];
  generatedAt: string;
  model?: string | null;
};

/** A doctor's visit: opened by scanning the patient's QR, closed by the doctor. */
export const encountersTable = pgTable(
  "encounters",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizationsTable.id, { onDelete: "cascade" }),
    doctorId: integer("doctor_id").references(() => usersTable.id, { onDelete: "set null" }),
    patientId: integer("patient_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("open"),
    reason: text("reason"),
    notes: text("notes"),
    diagnosis: text("diagnosis"),
    prescriptions: jsonb("prescriptions").$type<string[]>().notNull().default([]),
    followUp: text("follow_up"),
    summaryStatus: text("summary_status").notNull().default("queued"),
    brief: jsonb("brief").$type<PatientBriefData | null>(),
    closingSummary: text("closing_summary"),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (t) => [index("encounters_org_idx").on(t.organizationId, t.status), index("encounters_patient_idx").on(t.patientId)],
);

/** A patient's question/concern for a hospital — AI-triaged before it reaches them. */
export const careRequestsTable = pgTable(
  "care_requests",
  {
    id: serial("id").primaryKey(),
    patientId: integer("patient_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    organizationId: integer("organization_id").references(() => organizationsTable.id, { onDelete: "set null" }),
    message: text("message").notNull(),
    status: text("status").notNull().default("new"),
    triage: jsonb("triage").$type<TriageData | null>(),
    aiBrief: text("ai_brief"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("care_requests_org_idx").on(t.organizationId), index("care_requests_patient_idx").on(t.patientId)],
);

export type EncounterRow = typeof encountersTable.$inferSelect;
export type CareRequestRow = typeof careRequestsTable.$inferSelect;
