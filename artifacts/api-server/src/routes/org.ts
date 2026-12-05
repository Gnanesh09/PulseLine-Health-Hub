import { Router, type IRouter } from "express";
import {
  CloseEncounterBody,
  CreateStaffBody,
  ScanPatientBody,
  UpdateCareRequestBody,
  UpdateEncounterBody,
  UpdateStaffBody,
} from "@workspace/api-zod";
import {
  careRequestsTable,
  db,
  encountersTable,
  medicationsTable,
  organizationsTable,
  recordsTable,
  timelineEventsTable,
  usersTable,
  type EncounterRow,
  type OrganizationRow,
  type UserRow,
} from "@workspace/db";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { HttpError, idParam, notFound, parseBody, queryString } from "../lib/http";
import { currentUser, requireArea } from "../middlewares/session";
import { hashPassword } from "../services/auth";
import { addTimelineEvent, createNudge, loadPatient, parsePulseId } from "../services/patient";
import { toCareRequest, toEncounter, toMedication, toOrganization, toProfile, toRecord, toTimelineEvent } from "../services/serializers";
import { writeClosingSummary } from "../ai/agents/clinicalAgents";
import { Trace } from "../ai/tracer";
import { enqueue } from "../worker/queue";
import { iso } from "../lib/http";

const router: IRouter = Router();
router.use("/org", requireArea("org"));

async function myOrg(user: UserRow): Promise<OrganizationRow> {
  if (!user.organizationId) throw new HttpError(403, "Not part of an organization");
  const [org] = await db.select().from(organizationsTable).where(eq(organizationsTable.id, user.organizationId));
  if (!org) throw notFound("Organization not found");
  return org;
}

async function approvedOrg(user: UserRow) {
  const org = await myOrg(user);
  if (org.status !== "approved") throw new HttpError(403, `Your organization is ${org.status}. PulseLine must approve it first.`);
  return org;
}

function requireOrgAdmin(user: UserRow) {
  if (user.role !== "org_admin") throw new HttpError(403, "Only organization admins can manage staff");
}

async function staffCount(orgId: number) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(usersTable).where(eq(usersTable.organizationId, orgId));
  return r?.n ?? 0;
}

async function encounterDtos(rows: EncounterRow[], orgName: string) {
  if (!rows.length) return [];
  const ids = [...new Set(rows.flatMap((r) => [r.patientId, r.doctorId].filter((x): x is number => !!x)))];
  const people = await db.select({ id: usersTable.id, name: usersTable.name, pulseId: usersTable.pulseId }).from(usersTable).where(inArray(usersTable.id, ids));
  const byId = new Map(people.map((p) => [p.id, p]));
  return rows.map((e) =>
    toEncounter(e, {
      organizationName: orgName,
      doctorName: e.doctorId ? (byId.get(e.doctorId)?.name ?? null) : null,
      patientName: byId.get(e.patientId)?.name ?? "Patient",
      patientPulseId: byId.get(e.patientId)?.pulseId ?? "",
    }),
  );
}

const URGENCY_RANK = sql`case ${careRequestsTable.triage}->>'urgency' when 'emergency' then 0 when 'urgent' then 1 when 'routine' then 2 else 3 end`;

async function careRequestDtos(orgId: number, orgName: string, limit = 100, onlyOpen = false) {
  const conds = [eq(careRequestsTable.organizationId, orgId)];
  if (onlyOpen) conds.push(inArray(careRequestsTable.status, ["new", "escalated", "acknowledged"]));
  const rows = await db
    .select({ c: careRequestsTable, name: usersTable.name, pulseId: usersTable.pulseId })
    .from(careRequestsTable)
    .innerJoin(usersTable, eq(usersTable.id, careRequestsTable.patientId))
    .where(and(...conds))
    .orderBy(sql`case when ${careRequestsTable.status} in ('resolved') then 1 else 0 end`, URGENCY_RANK, desc(careRequestsTable.createdAt))
    .limit(limit);
  return rows.map((r) => toCareRequest(r.c, { patientName: r.name, patientPulseId: r.pulseId ?? "", organizationName: orgName }));
}

// ---------- organization ----------
router.get("/org/me", async (req, res): Promise<void> => {
  const org = await myOrg(currentUser(req));
  res.json(toOrganization(org, await staffCount(org.id)));
});

router.get("/org/dashboard", async (req, res): Promise<void> => {
  const org = await approvedOrg(currentUser(req));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const weekAgo = new Date(Date.now() - 7 * 86400_000);
  const [counts] = (
    await db.execute(sql`
    select
      (select count(*) from encounters where organization_id = ${org.id} and status = 'open')::int as open,
      (select count(*) from encounters where organization_id = ${org.id} and opened_at >= ${today.toISOString()})::int as today,
      (select count(*) from encounters where organization_id = ${org.id} and status = 'closed' and closed_at >= ${weekAgo.toISOString()})::int as closed_week,
      (select count(*) from care_requests where organization_id = ${org.id} and status in ('new','escalated'))::int as pending
  `)
  ).rows as { open: number; today: number; closed_week: number; pending: number }[];
  const recent = await db
    .select()
    .from(encountersTable)
    .where(eq(encountersTable.organizationId, org.id))
    .orderBy(desc(encountersTable.openedAt))
    .limit(6);
  const urgent = (await careRequestDtos(org.id, org.name, 5, true)).filter(
    (c) => c.triage?.urgency === "emergency" || c.triage?.urgency === "urgent" || c.status === "new",
  );
  const staff = await staffCount(org.id);
  res.json({
    organization: toOrganization(org, staff),
    openEncounters: counts?.open ?? 0,
    todayEncounters: counts?.today ?? 0,
    closedThisWeek: counts?.closed_week ?? 0,
    pendingCareRequests: counts?.pending ?? 0,
    staffCount: staff,
    recentEncounters: await encounterDtos(recent, org.name),
    urgentCareRequests: urgent,
  });
});

// ---------- staff ----------
async function staffDto(u: UserRow) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(encountersTable).where(eq(encountersTable.doctorId, u.id));
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role === "org_admin" ? ("admin" as const) : ("staff" as const),
    title: u.staffTitle,
    specialty: u.specialty,
    active: u.active,
    encountersHandled: r?.n ?? 0,
    createdAt: iso(u.createdAt)!,
  };
}

router.get("/org/staff", async (req, res): Promise<void> => {
  const org = await myOrg(currentUser(req));
  const rows = await db.select().from(usersTable).where(eq(usersTable.organizationId, org.id)).orderBy(asc(usersTable.role), asc(usersTable.name));
  res.json(await Promise.all(rows.map(staffDto)));
});

router.post("/org/staff", async (req, res): Promise<void> => {
  const me = currentUser(req);
  requireOrgAdmin(me);
  const org = await approvedOrg(me);
  const body = parseBody(CreateStaffBody, req);
  const email = body.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "Enter a valid email");
  const [exists] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, email));
  if (exists) throw new HttpError(409, "An account with this email already exists");
  const [u] = await db
    .insert(usersTable)
    .values({
      email,
      name: body.name.trim(),
      phone: body.phone ?? null,
      passwordHash: await hashPassword(body.password),
      role: body.role === "admin" ? "org_admin" : "org_staff",
      organizationId: org.id,
      staffTitle: body.title ?? (body.role === "admin" ? "admin" : "doctor"),
      specialty: body.specialty ?? null,
    })
    .returning();
  res.status(201).json(await staffDto(u!));
});

router.patch("/org/staff/:id", async (req, res): Promise<void> => {
  const me = currentUser(req);
  requireOrgAdmin(me);
  const org = await myOrg(me);
  const id = idParam(req);
  const body = parseBody(UpdateStaffBody, req);
  if (id === me.id && (body.active === false || body.role === "staff")) throw new HttpError(400, "You can't demote or deactivate yourself");
  const [u] = await db
    .update(usersTable)
    .set({
      ...(body.role ? { role: body.role === "admin" ? "org_admin" : "org_staff" } : {}),
      ...(body.title !== undefined ? { staffTitle: body.title } : {}),
      ...(body.specialty !== undefined ? { specialty: body.specialty } : {}),
      ...(body.active !== undefined ? { active: body.active } : {}),
      ...(body.password ? { passwordHash: await hashPassword(body.password) } : {}),
    })
    .where(and(eq(usersTable.id, id), eq(usersTable.organizationId, org.id)))
    .returning();
  if (!u) throw notFound("Staff member not found");
  res.json(await staffDto(u));
});

router.delete("/org/staff/:id", async (req, res): Promise<void> => {
  const me = currentUser(req);
  requireOrgAdmin(me);
  const org = await myOrg(me);
  const id = idParam(req);
  if (id === me.id) throw new HttpError(400, "You can't remove yourself");
  await db.delete(usersTable).where(and(eq(usersTable.id, id), eq(usersTable.organizationId, org.id), ne(usersTable.role, "super_admin")));
  res.status(204).end();
});

// ---------- encounters ----------
router.post("/org/scan", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const org = await approvedOrg(me);
  const body = parseBody(ScanPatientBody, req);
  if (!body.pulseId.trim()) throw new HttpError(400, "Enter or scan a Pulse ID");
  const pulseId = parsePulseId(body.pulseId);
  const [patient] = await db.select().from(usersTable).where(and(eq(usersTable.pulseId, pulseId), eq(usersTable.role, "patient")));
  if (!patient) throw new HttpError(404, `No patient found for ${pulseId}`);

  // Re-use an open visit for the same patient at this organization.
  const [open] = await db
    .select()
    .from(encountersTable)
    .where(and(eq(encountersTable.organizationId, org.id), eq(encountersTable.patientId, patient.id), eq(encountersTable.status, "open")));
  if (open) {
    res.status(201).json((await encounterDtos([open], org.name))[0]);
    return;
  }
  const [enc] = await db
    .insert(encountersTable)
    .values({ organizationId: org.id, doctorId: me.id, patientId: patient.id, reason: body.reason?.trim() || null, summaryStatus: "queued" })
    .returning();
  // The AI brief is generated in the background while the doctor greets the patient.
  await enqueue("encounter_summary", { encounterId: enc!.id }, { type: "encounter", id: enc!.id });
  await addTimelineEvent({
    patientId: patient.id,
    occurredAt: new Date(),
    kind: "visit",
    title: `Checked in at ${org.name}`,
    description: body.reason?.trim() || null,
    severity: "info",
    refType: "encounter",
    refId: enc!.id,
    organizationId: org.id,
  });
  res.status(201).json((await encounterDtos([enc!], org.name))[0]);
});

router.get("/org/encounters", async (req, res): Promise<void> => {
  const org = await approvedOrg(currentUser(req));
  const status = queryString(req, "status");
  const conds = [eq(encountersTable.organizationId, org.id)];
  if (status === "open" || status === "closed") conds.push(eq(encountersTable.status, status));
  const rows = await db.select().from(encountersTable).where(and(...conds)).orderBy(desc(encountersTable.openedAt)).limit(200);
  res.json(await encounterDtos(rows, org.name));
});

async function loadEncounter(user: UserRow, id: number) {
  const org = await approvedOrg(user);
  const [enc] = await db.select().from(encountersTable).where(and(eq(encountersTable.id, id), eq(encountersTable.organizationId, org.id)));
  if (!enc) throw notFound("Visit not found");
  return { org, enc };
}

router.get("/org/encounters/:id", async (req, res): Promise<void> => {
  const { org, enc } = await loadEncounter(currentUser(req), idParam(req));
  const { user, profile } = await loadPatient(enc.patientId);
  const [records, meds, timeline, prev] = await Promise.all([
    db.select().from(recordsTable).where(eq(recordsTable.patientId, enc.patientId)).orderBy(desc(recordsTable.createdAt)).limit(30),
    db.select().from(medicationsTable).where(and(eq(medicationsTable.patientId, enc.patientId), eq(medicationsTable.active, true))),
    db
      .select({ e: timelineEventsTable, org: organizationsTable.name })
      .from(timelineEventsTable)
      .leftJoin(organizationsTable, eq(organizationsTable.id, timelineEventsTable.organizationId))
      .where(eq(timelineEventsTable.patientId, enc.patientId))
      .orderBy(desc(timelineEventsTable.occurredAt))
      .limit(25),
    db
      .select({ e: encountersTable, org: organizationsTable.name })
      .from(encountersTable)
      .innerJoin(organizationsTable, eq(organizationsTable.id, encountersTable.organizationId))
      .where(and(eq(encountersTable.patientId, enc.patientId), ne(encountersTable.id, enc.id), eq(encountersTable.status, "closed")))
      .orderBy(desc(encountersTable.closedAt))
      .limit(10),
  ]);
  const prevDtos = [];
  for (const p of prev) prevDtos.push(...(await encounterDtos([p.e], p.org)));
  res.json({
    encounter: (await encounterDtos([enc], org.name))[0],
    patient: toProfile(user, profile),
    brief: enc.brief ?? null,
    records: records.map((r) => toRecord(r)),
    medications: meds.map(toMedication),
    timeline: timeline.map((t) => toTimelineEvent(t.e, t.org)),
    previousVisits: prevDtos,
  });
});

function encounterPatch(body: { notes?: string; diagnosis?: string; prescriptions?: string[]; followUp?: string }) {
  return {
    ...(body.notes !== undefined ? { notes: body.notes } : {}),
    ...(body.diagnosis !== undefined ? { diagnosis: body.diagnosis } : {}),
    ...(body.prescriptions !== undefined ? { prescriptions: body.prescriptions.map((p) => p.trim()).filter(Boolean) } : {}),
    ...(body.followUp !== undefined ? { followUp: body.followUp } : {}),
  };
}

router.patch("/org/encounters/:id", async (req, res): Promise<void> => {
  const { org, enc } = await loadEncounter(currentUser(req), idParam(req));
  if (enc.status === "closed") throw new HttpError(409, "This visit is closed");
  const body = parseBody(UpdateEncounterBody, req);
  const [row] = await db.update(encountersTable).set(encounterPatch(body)).where(eq(encountersTable.id, enc.id)).returning();
  res.json((await encounterDtos([row!], org.name))[0]);
});

router.post("/org/encounters/:id/close", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const { org, enc } = await loadEncounter(me, idParam(req));
  if (enc.status === "closed") throw new HttpError(409, "This visit is already closed");
  const body = parseBody(CloseEncounterBody, req);
  const merged = { ...enc, ...encounterPatch(body) };
  const trace = new Trace("visit_closing", "close_visit", me.id, `Encounter ${enc.id}`);
  const summary = await writeClosingSummary(trace, {
    reason: merged.reason,
    notes: merged.notes,
    diagnosis: merged.diagnosis,
    prescriptions: merged.prescriptions,
    followUp: merged.followUp,
  });
  await trace.finish({ output: summary });
  const [row] = await db
    .update(encountersTable)
    .set({ ...encounterPatch(body), status: "closed", closedAt: new Date(), closingSummary: summary, doctorId: enc.doctorId ?? me.id })
    .where(eq(encountersTable.id, enc.id))
    .returning();

  await addTimelineEvent({
    patientId: enc.patientId,
    occurredAt: new Date(),
    kind: merged.diagnosis ? "diagnosis" : "visit",
    title: merged.diagnosis ? `${merged.diagnosis} — ${org.name}` : `Visit at ${org.name}`,
    description: summary,
    severity: "info",
    refType: "encounter",
    refId: enc.id,
    organizationId: org.id,
  });
  if (merged.prescriptions.length) {
    await createNudge({
      patientId: enc.patientId,
      kind: "approval",
      title: `Add medicines from your visit at ${org.name}?`,
      body: merged.prescriptions.join(", "),
      priority: "high",
      options: [
        { id: "yes", label: "Add to my medicines" },
        { id: "no", label: "Not now" },
      ],
      sourceAgent: "visit_closing",
      dedupeKey: `encounter-meds-${enc.id}`,
      payload: { action: "add_medications", encounterId: enc.id, medications: merged.prescriptions.map((p) => ({ name: p })) },
    });
  }
  if (merged.followUp) {
    await createNudge({
      patientId: enc.patientId,
      kind: "reminder",
      title: "Follow-up advised",
      body: `${org.name}: ${merged.followUp}`,
      priority: "normal",
      options: [{ id: "ok", label: "Okay" }],
      sourceAgent: "visit_closing",
      dedupeKey: `encounter-followup-${enc.id}`,
    });
  }
  res.json((await encounterDtos([row!], org.name))[0]);
});

router.post("/org/encounters/:id/summary/refresh", async (req, res): Promise<void> => {
  const { org, enc } = await loadEncounter(currentUser(req), idParam(req));
  const [row] = await db.update(encountersTable).set({ summaryStatus: "queued" }).where(eq(encountersTable.id, enc.id)).returning();
  await enqueue("encounter_summary", { encounterId: enc.id }, { type: "encounter", id: enc.id });
  res.json((await encounterDtos([row!], org.name))[0]);
});

// ---------- care requests ----------
router.get("/org/care-requests", async (req, res): Promise<void> => {
  const org = await approvedOrg(currentUser(req));
  res.json(await careRequestDtos(org.id, org.name));
});

router.patch("/org/care-requests/:id", async (req, res): Promise<void> => {
  const org = await approvedOrg(currentUser(req));
  const body = parseBody(UpdateCareRequestBody, req);
  const [row] = await db
    .update(careRequestsTable)
    .set({ status: body.status })
    .where(and(eq(careRequestsTable.id, idParam(req)), eq(careRequestsTable.organizationId, org.id)))
    .returning();
  if (!row) throw notFound("Request not found");
  const [p] = await db.select().from(usersTable).where(eq(usersTable.id, row.patientId));
  if (body.status === "scheduled" || body.status === "resolved") {
    await createNudge({
      patientId: row.patientId,
      kind: "insight",
      title: body.status === "scheduled" ? `${org.name} scheduled your request` : `${org.name} resolved your request`,
      body: row.message.slice(0, 140),
      priority: "normal",
      options: [{ id: "ok", label: "Okay" }],
      sourceAgent: "care_request",
      dedupeKey: `care-${row.id}-${body.status}`,
    });
  }
  res.json(toCareRequest(row, { patientName: p?.name ?? "Patient", patientPulseId: p?.pulseId ?? "", organizationName: org.name }));
});

export default router;

// Organizations directory (any signed-in user).
export const directoryRouter: IRouter = Router();
directoryRouter.get("/organizations", async (req, res): Promise<void> => {
  const type = queryString(req, "type");
  const conds = [eq(organizationsTable.status, "approved")];
  if (type) conds.push(eq(organizationsTable.type, type));
  const rows = await db.select().from(organizationsTable).where(and(...conds)).orderBy(asc(organizationsTable.name));
  res.json(rows.map((o) => toOrganization(o)));
});
