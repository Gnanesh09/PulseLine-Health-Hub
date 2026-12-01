import {
  db,
  encountersTable,
  medicationsTable,
  nudgesTable,
  organizationsTable,
  patientProfilesTable,
  recordsTable,
  scheduleItemsTable,
  timelineEventsTable,
  usersTable,
  type NudgeOptionData,
} from "@workspace/db";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { randomInt } from "node:crypto";
import { ageFromDob, notFound } from "../lib/http";

export async function loadPatient(userId: number) {
  const [row] = await db
    .select()
    .from(usersTable)
    .leftJoin(patientProfilesTable, eq(patientProfilesTable.userId, usersTable.id))
    .where(and(eq(usersTable.id, userId), eq(usersTable.role, "patient")));
  if (!row) throw notFound("Patient not found");
  return { user: row.users, profile: row.patient_profiles };
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Human-friendly unique Pulse ID, e.g. PL-7KQ2-M9XA. */
export async function generatePulseId(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const part = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    const id = `PL-${part()}-${part()}`;
    const [exists] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.pulseId, id));
    if (!exists) return id;
  }
  throw new Error("Could not allocate a Pulse ID");
}

export const qrPayloadFor = (pulseId: string) => `pulseline://patient/${pulseId}`;

/** Accepts a raw Pulse ID or the QR payload and returns the Pulse ID. */
export function parsePulseId(input: string): string {
  const trimmed = input.trim();
  const m = trimmed.match(/PL-[A-Z0-9]{4}-[A-Z0-9]{4}/i);
  return (m ? m[0] : trimmed).toUpperCase();
}

export async function addTimelineEvent(e: typeof timelineEventsTable.$inferInsert) {
  const [row] = await db.insert(timelineEventsTable).values(e).returning();
  return row!;
}

/**
 * Make sure today's medication doses exist as schedule items (idempotent).
 * Runs under a per-patient advisory lock: the web and mobile apps load several
 * screens at once, and without it parallel requests insert the same doses twice.
 */
export async function ensureTodaySchedule(patientId: number): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${7_200_000 + patientId})`);
    await ensureTodayScheduleLocked(tx, patientId);
  });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function ensureTodayScheduleLocked(db: Tx, patientId: number): Promise<void> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 24 * 3600_000);
  const meds = await db
    .select()
    .from(medicationsTable)
    .where(and(eq(medicationsTable.patientId, patientId), eq(medicationsTable.active, true)));
  if (!meds.length) return;
  const existing = await db
    .select({ medicationId: scheduleItemsTable.medicationId, dueAt: scheduleItemsTable.dueAt })
    .from(scheduleItemsTable)
    .where(
      and(
        eq(scheduleItemsTable.patientId, patientId),
        eq(scheduleItemsTable.kind, "medication"),
        gte(scheduleItemsTable.dueAt, start),
        lt(scheduleItemsTable.dueAt, end),
      ),
    );
  const have = new Set(existing.map((e) => `${e.medicationId}-${e.dueAt.getHours()}:${e.dueAt.getMinutes()}`));
  const toInsert: (typeof scheduleItemsTable.$inferInsert)[] = [];
  for (const m of meds) {
    for (const t of m.times ?? []) {
      const [h, min] = t.split(":").map(Number);
      if (h === undefined || Number.isNaN(h)) continue;
      const due = new Date(start);
      due.setHours(h, min ?? 0, 0, 0);
      const key = `${m.id}-${due.getHours()}:${due.getMinutes()}`;
      if (have.has(key)) continue;
      toInsert.push({
        patientId,
        kind: "medication",
        title: `${m.name}${m.dosage ? ` ${m.dosage}` : ""}`,
        detail: m.instructions,
        dueAt: due,
        source: "medication",
        medicationId: m.id,
      });
    }
  }
  if (toInsert.length) await db.insert(scheduleItemsTable).values(toInsert);
}

/** Compact text description of a patient used as LLM context. */
export async function patientContextText(patientId: number): Promise<string> {
  const { user, profile } = await loadPatient(patientId);
  const meds = await db
    .select()
    .from(medicationsTable)
    .where(and(eq(medicationsTable.patientId, patientId), eq(medicationsTable.active, true)));
  const records = await db
    .select({ title: recordsTable.title, summary: recordsTable.aiSummary, date: recordsTable.recordDate, createdAt: recordsTable.createdAt })
    .from(recordsTable)
    .where(and(eq(recordsTable.patientId, patientId), eq(recordsTable.status, "ready")))
    .orderBy(desc(recordsTable.createdAt))
    .limit(6);
  const visits = await db
    .select({ diagnosis: encountersTable.diagnosis, closedAt: encountersTable.closedAt, org: organizationsTable.name })
    .from(encountersTable)
    .leftJoin(organizationsTable, eq(organizationsTable.id, encountersTable.organizationId))
    .where(and(eq(encountersTable.patientId, patientId), eq(encountersTable.status, "closed")))
    .orderBy(desc(encountersTable.closedAt))
    .limit(4);
  const age = ageFromDob(profile?.dateOfBirth);
  return [
    `Name: ${user.name}${age !== null ? `, ${age} years` : ""}${profile?.gender ? `, ${profile.gender}` : ""}${profile?.city ? `, ${profile.city}` : ""}`,
    `Blood group: ${profile?.bloodGroup ?? "unknown"}`,
    `Conditions: ${profile?.conditions?.join(", ") || "none recorded"}`,
    `Allergies: ${profile?.allergies?.join(", ") || "none recorded"}`,
    `Active medications: ${meds.map((m) => `${m.name} ${m.dosage ?? ""} ${m.frequency ?? ""}`.trim()).join("; ") || "none"}`,
    `Recent records: ${records.map((r) => `${r.title} (${r.date ?? r.createdAt.toISOString().slice(0, 10)}): ${r.summary ?? ""}`).join(" | ") || "none"}`,
    `Recent visits: ${visits.map((v) => `${v.org ?? "Hospital"} ${v.closedAt?.toISOString().slice(0, 10) ?? ""}: ${v.diagnosis ?? ""}`).join(" | ") || "none"}`,
  ].join("\n");
}

/** Create a nudge unless an open one with the same dedupe key exists. */
export async function createNudge(n: {
  patientId: number;
  title: string;
  body: string;
  kind?: string;
  priority?: "low" | "normal" | "high" | "critical";
  options?: NudgeOptionData[];
  sourceAgent?: string;
  dedupeKey?: string;
  payload?: Record<string, unknown>;
}) {
  if (n.dedupeKey) {
    const [existing] = await db
      .select({ id: nudgesTable.id })
      .from(nudgesTable)
      .where(
        and(
          eq(nudgesTable.patientId, n.patientId),
          eq(nudgesTable.dedupeKey, n.dedupeKey),
          sql`${nudgesTable.status} in ('open','dismissed','snoozed')`,
        ),
      );
    if (existing) return null;
  }
  const [row] = await db
    .insert(nudgesTable)
    .values({
      patientId: n.patientId,
      title: n.title,
      body: n.body,
      kind: n.kind ?? "question",
      priority: n.priority ?? "normal",
      options: n.options ?? [],
      sourceAgent: n.sourceAgent ?? null,
      dedupeKey: n.dedupeKey ?? null,
      payload: n.payload ?? {},
    })
    .returning();
  return row!;
}

/**
 * Dismissed high/critical nudges come back after the configured number of
 * hours; this re-opens any whose resurface time has passed.
 */
export async function resurfaceNudges(patientId: number) {
  await db
    .update(nudgesTable)
    .set({ status: "open", resurfaceAt: null })
    .where(
      and(
        eq(nudgesTable.patientId, patientId),
        sql`${nudgesTable.status} in ('dismissed','snoozed')`,
        sql`${nudgesTable.resurfaceAt} is not null and ${nudgesTable.resurfaceAt} <= now()`,
      ),
    );
}
