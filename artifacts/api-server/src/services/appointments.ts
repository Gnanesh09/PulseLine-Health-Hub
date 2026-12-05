import { appointmentsTable, db, organizationsTable, usersTable, type AppointmentRow, type OrganizationRow } from "@workspace/db";
import { and, asc, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { HttpError, badRequest, iso, notFound } from "../lib/http";
import { addTimelineEvent, createNudge } from "./patient";
import { toOrg, toUser } from "./realtime";

/**
 * Appointment requests. Slots are 30 minutes inside the organization's
 * opening hours (09:00-20:00 for 24x7 hospitals' OPD) over the next 3 days,
 * minus slots already requested or confirmed.
 */
const SLOT_MIN = 30;
const IST_OFFSET_MIN = 330;

function istDateParts(d: Date) {
  const ist = new Date(d.getTime() + IST_OFFSET_MIN * 60_000);
  return { y: ist.getUTCFullYear(), m: ist.getUTCMonth(), day: ist.getUTCDate() };
}
const istAt = (y: number, m: number, day: number, minutes: number) => new Date(Date.UTC(y, m, day, 0, minutes) - IST_OFFSET_MIN * 60_000);
const toMin = (s: string | null | undefined, fb: number) => {
  const m = s?.match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : fb;
};

function opdHours(o: OrganizationRow) {
  if (o.open24x7 || !o.opensAt || !o.closesAt) return { open: 9 * 60, close: 20 * 60 };
  return { open: toMin(o.opensAt, 9 * 60), close: toMin(o.closesAt, 20 * 60) };
}

export async function approvedCareOrg(orgId: number) {
  const [o] = await db.select().from(organizationsTable).where(eq(organizationsTable.id, orgId));
  if (!o || o.status !== "approved" || !["hospital", "clinic"].includes(o.type)) throw notFound("Hospital not found");
  return o;
}

export async function availableSlots(orgId: number, days = 3) {
  const o = await approvedCareOrg(orgId);
  const { open, close } = opdHours(o);
  const now = new Date();
  const start = istDateParts(now);
  const horizon = istAt(start.y, start.m, start.day + days, 0);
  const taken = await db
    .select({ startsAt: appointmentsTable.startsAt })
    .from(appointmentsTable)
    .where(
      and(
        eq(appointmentsTable.organizationId, orgId),
        inArray(appointmentsTable.status, ["requested", "confirmed"]),
        gte(appointmentsTable.startsAt, now),
        lt(appointmentsTable.startsAt, horizon),
      ),
    );
  const busy = new Set(taken.map((t) => t.startsAt.getTime()));
  const out: { date: string; slots: { startsAt: string; available: boolean }[] }[] = [];
  for (let i = 0; i < days; i++) {
    const slots = [];
    for (let m = open; m + SLOT_MIN <= close; m += SLOT_MIN) {
      const at = istAt(start.y, start.m, start.day + i, m);
      if (at.getTime() < now.getTime() + 30 * 60_000) continue;
      slots.push({ startsAt: at.toISOString(), available: !busy.has(at.getTime()) });
    }
    const dateIso = new Date(istAt(start.y, start.m, start.day + i, 12 * 60).getTime() + IST_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
    if (slots.length) out.push({ date: dateIso, slots });
  }
  return { organizationId: o.id, organizationName: o.name, days: out };
}

async function appointmentDto(a: AppointmentRow) {
  const [o] = await db.select().from(organizationsTable).where(eq(organizationsTable.id, a.organizationId));
  const [p] = await db.select({ name: usersTable.name, phone: usersTable.phone, pulseId: usersTable.pulseId }).from(usersTable).where(eq(usersTable.id, a.patientId));
  return {
    id: a.id,
    organizationId: a.organizationId,
    organizationName: o?.name ?? "Hospital",
    organizationPhone: o?.phone ?? null,
    patientId: a.patientId,
    patientName: p?.name ?? "Patient",
    patientPhone: p?.phone ?? null,
    patientPulseId: p?.pulseId ?? null,
    startsAt: iso(a.startsAt)!,
    reason: a.reason,
    status: a.status as "requested" | "confirmed" | "declined" | "cancelled",
    note: a.note,
    source: a.source,
    decidedAt: iso(a.decidedAt),
    createdAt: iso(a.createdAt)!,
  };
}
export type AppointmentDto = Awaited<ReturnType<typeof appointmentDto>>;

const fmtIst = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export async function requestAppointment(patientId: number, orgId: number, startsAtRaw: string | Date, reason: string | null, source: "patient" | "ai" = "patient") {
  const o = await approvedCareOrg(orgId);
  const startsAt = new Date(startsAtRaw);
  if (Number.isNaN(startsAt.getTime())) throw badRequest("Pick a valid time");
  if (startsAt.getTime() < Date.now()) throw badRequest("That time has already passed");
  const [clash] = await db
    .select({ id: appointmentsTable.id })
    .from(appointmentsTable)
    .where(and(eq(appointmentsTable.organizationId, orgId), eq(appointmentsTable.startsAt, startsAt), inArray(appointmentsTable.status, ["requested", "confirmed"])));
  if (clash) throw new HttpError(409, "That slot was just taken. Please pick another.");
  const [a] = await db
    .insert(appointmentsTable)
    .values({ patientId, organizationId: orgId, startsAt, reason: reason?.slice(0, 300) || null, source })
    .returning();
  await addTimelineEvent({
    patientId,
    occurredAt: new Date(),
    kind: "care_request",
    title: `Requested a visit at ${o.name}`,
    description: `${fmtIst(startsAt)}${reason ? ` · ${reason}` : ""}`,
    severity: "info",
    refType: "appointment",
    refId: a!.id,
    organizationId: orgId,
  });
  toOrg(orgId, { type: "appointment.new", appointmentId: a!.id });
  return appointmentDto(a!);
}

export async function listPatientAppointments(patientId: number) {
  const rows = await db.select().from(appointmentsTable).where(eq(appointmentsTable.patientId, patientId)).orderBy(desc(appointmentsTable.startsAt)).limit(30);
  return Promise.all(rows.map(appointmentDto));
}

export async function cancelAppointment(patientId: number, id: number) {
  const [a] = await db
    .update(appointmentsTable)
    .set({ status: "cancelled" })
    .where(and(eq(appointmentsTable.id, id), eq(appointmentsTable.patientId, patientId), inArray(appointmentsTable.status, ["requested", "confirmed"])))
    .returning();
  if (!a) throw new HttpError(409, "This appointment can't be cancelled");
  toOrg(a.organizationId, { type: "appointment.cancelled", appointmentId: id });
  return appointmentDto(a);
}

export async function listOrgAppointments(orgId: number) {
  const rows = await db
    .select()
    .from(appointmentsTable)
    .where(eq(appointmentsTable.organizationId, orgId))
    .orderBy(asc(appointmentsTable.startsAt))
    .limit(100);
  return Promise.all(rows.map(appointmentDto));
}

export async function decideAppointment(orgId: number, userId: number, id: number, decision: "confirmed" | "declined", note: string | null) {
  const [a] = await db
    .update(appointmentsTable)
    .set({ status: decision, note: note?.slice(0, 300) || null, decidedById: userId, decidedAt: new Date() })
    .where(and(eq(appointmentsTable.id, id), eq(appointmentsTable.organizationId, orgId), eq(appointmentsTable.status, "requested")))
    .returning();
  if (!a) {
    const [exists] = await db
      .select({ id: appointmentsTable.id })
      .from(appointmentsTable)
      .where(and(eq(appointmentsTable.id, id), eq(appointmentsTable.organizationId, orgId)));
    if (!exists) throw new HttpError(404, "Appointment request not found");
    throw new HttpError(409, "This request was already handled");
  }
  const [o] = await db.select({ name: organizationsTable.name }).from(organizationsTable).where(eq(organizationsTable.id, orgId));
  await createNudge({
    patientId: a.patientId,
    kind: "insight",
    title: decision === "confirmed" ? `${o?.name} confirmed your visit` : `${o?.name} could not take that slot`,
    body: decision === "confirmed" ? `${fmtIst(a.startsAt)}${note ? `. ${note}` : ""}` : note || "Please pick another time.",
    priority: decision === "confirmed" ? "normal" : "high",
    options: [{ id: "ok", label: "Okay" }],
    sourceAgent: "appointments",
    dedupeKey: `appointment-${a.id}-${decision}`,
  });
  toUser(a.patientId, { type: "appointment.updated", appointmentId: a.id, status: decision });
  return appointmentDto(a);
}
