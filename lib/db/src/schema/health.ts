import {
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { usersTable, organizationsTable } from "./identity";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export type Finding = {
  label: string;
  value: string;
  unit?: string | null;
  flag?: string | null;
  referenceRange?: string | null;
};

/** Uploaded health records (PDF / image) and their AI analysis. */
export const recordsTable = pgTable(
  "records",
  {
    id: serial("id").primaryKey(),
    patientId: integer("patient_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    recordType: text("record_type").notNull().default("other"),
    status: text("status").notNull().default("queued"), // queued | processing | ready | failed
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    recordDate: date("record_date"),
    issuer: text("issuer"),
    extractedText: text("extracted_text"),
    aiSummary: text("ai_summary"),
    findings: jsonb("findings").$type<Finding[]>().notNull().default([]),
    medicationsDetected: jsonb("medications_detected").$type<string[]>().notNull().default([]),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    error: text("error"),
    taskId: integer("task_id"),
    vectorIndexed: boolean("vector_indexed").notNull().default(false),
    /** Number of files (photos / PDFs) in this record — one upload holds up to 10. */
    pageCount: integer("page_count").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("records_patient_idx").on(t.patientId)],
);

/**
 * Legacy single-file storage (records created before multi-page uploads).
 * New uploads use `record_pages`; reads fall back to this table.
 */
export const recordFilesTable = pgTable("record_files", {
  recordId: integer("record_id")
    .primaryKey()
    .references(() => recordsTable.id, { onDelete: "cascade" }),
  data: bytea("data").notNull(),
});

/**
 * One file (page) of a record. Stored in ImageKit (private file) when
 * IMAGEKIT_* keys are set, otherwise in Postgres (`data`).
 */
export const recordPagesTable = pgTable(
  "record_pages",
  {
    id: serial("id").primaryKey(),
    recordId: integer("record_id")
      .notNull()
      .references(() => recordsTable.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    storage: text("storage").notNull().default("db"), // imagekit | db
    imagekitFileId: text("imagekit_file_id"),
    imagekitPath: text("imagekit_path"),
    data: bytea("data"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("record_pages_record_idx").on(t.recordId)],
);

export const medicationsTable = pgTable(
  "medications",
  {
    id: serial("id").primaryKey(),
    patientId: integer("patient_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    dosage: text("dosage"),
    frequency: text("frequency"),
    times: jsonb("times").$type<string[]>().notNull().default([]),
    instructions: text("instructions"),
    prescribedBy: text("prescribed_by"),
    startDate: date("start_date"),
    endDate: date("end_date"),
    active: boolean("active").notNull().default(true),
    source: text("source"), // user | ai | doctor | record
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("medications_patient_idx").on(t.patientId)],
);

export const scheduleItemsTable = pgTable(
  "schedule_items",
  {
    id: serial("id").primaryKey(),
    patientId: integer("patient_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // medication | appointment | test | task | activity
    title: text("title").notNull(),
    detail: text("detail"),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("pending"),
    source: text("source").notNull().default("user"),
    medicationId: integer("medication_id").references(() => medicationsTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("schedule_patient_due_idx").on(t.patientId, t.dueAt)],
);

/** The Pulse Line — every event in a person's health journey. */
export const timelineEventsTable = pgTable(
  "timeline_events",
  {
    id: serial("id").primaryKey(),
    patientId: integer("patient_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    severity: text("severity"),
    refType: text("ref_type"),
    refId: integer("ref_id"),
    organizationId: integer("organization_id").references(() => organizationsTable.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("timeline_patient_time_idx").on(t.patientId, t.occurredAt)],
);

export type NudgeOptionData = { id: string; label: string };

/** AI quick prompts shown above the bottom nav. */
export const nudgesTable = pgTable(
  "nudges",
  {
    id: serial("id").primaryKey(),
    patientId: integer("patient_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("question"),
    title: text("title").notNull(),
    body: text("body").notNull(),
    priority: text("priority").notNull().default("normal"),
    status: text("status").notNull().default("open"),
    options: jsonb("options").$type<NudgeOptionData[]>().notNull().default([]),
    resurfaceAt: timestamp("resurface_at", { withTimezone: true }),
    answer: text("answer"),
    sourceAgent: text("source_agent"),
    dedupeKey: text("dedupe_key"),
    /** Machine-readable intent for option handling, e.g. { action: "add_medications", recordId } */
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("nudges_patient_idx").on(t.patientId, t.status)],
);

export type RecordRow = typeof recordsTable.$inferSelect;
export type RecordPageRow = typeof recordPagesTable.$inferSelect;
export type MedicationRow = typeof medicationsTable.$inferSelect;
export type ScheduleItemRow = typeof scheduleItemsTable.$inferSelect;
export type TimelineEventRow = typeof timelineEventsTable.$inferSelect;
export type NudgeRow = typeof nudgesTable.$inferSelect;
