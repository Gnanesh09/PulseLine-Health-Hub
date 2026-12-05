import { Router, type IRouter } from "express";
import {
  AddFamilyMemberBody,
  CreateCareRequestBody,
  CreateMedicationBody,
  CreateScheduleItemBody,
  RespondToNudgeBody,
  UpdateMedicationBody,
  UpdateMyProfileBody,
  UpdateScheduleItemBody,
} from "@workspace/api-zod";
import {
  agentActionsTable,
  careRequestsTable,
  db,
  encountersTable,
  familyLinksTable,
  medicationsTable,
  nudgesTable,
  organizationsTable,
  patientProfilesTable,
  scheduleItemsTable,
  timelineEventsTable,
  usersTable,
} from "@workspace/db";
import { and, asc, desc, eq, gte, lt, or, sql } from "drizzle-orm";
import { HttpError, idParam, notFound, parseBody, queryString } from "../lib/http";
import { currentUser, requireArea } from "../middlewares/session";
import {
  addTimelineEvent,
  ensureTodaySchedule,
  loadPatient,
  parsePulseId,
  qrPayloadFor,
  resurfaceNudges,
} from "../services/patient";
import {
  toCareRequest,
  toEncounter,
  toMedication,
  toNudge,
  toProfile,
  toSchedule,
  toTimelineEvent,
} from "../services/serializers";
import { getSettings } from "../services/settings";
import { validLatLng } from "../services/geo";
import { submitCareRequest } from "../ai/tools";
import { ageFromDob } from "../lib/http";

const router: IRouter = Router();
router.use(["/me", "/patient"], requireArea("patient"));

const PRIORITY_RANK = sql`case ${nudgesTable.priority} when 'critical' then 0 when 'high' then 1 when 'normal' then 2 else 3 end`;

const BANNERS = [
  {
    id: "checkup",
    title: "Full body check-up at 40% off",
    subtitle: "72 tests incl. HbA1c, lipid and thyroid. Home sample pickup.",
    cta: "Book now",
    href: null,
    sponsor: "CarePlus Diagnostics",
    tone: "rose",
  },
  {
    id: "pharmacy",
    title: "Medicines delivered in 2 hours",
    subtitle: "Upload a prescription and refill your monthly medicines.",
    cta: "Refill",
    href: null,
    sponsor: "Sunrise Pharmacy",
    tone: "amber",
  },
  {
    id: "insurance",
    title: "Health cover for parents 60+",
    subtitle: "Pre-existing diabetes covered from day 31.",
    cta: "See plans",
    href: null,
    sponsor: "PulseLine Partners",
    tone: "sky",
  },
];

// ---------- profile ----------
/** The home spot picked on the map. `null` clears it; omitted leaves it alone. */
function homePatch(h: { latitude: number; longitude: number; accuracyM?: number; address?: string } | null | undefined) {
  if (h === undefined) return {};
  if (h === null) return { homeLatitude: null, homeLongitude: null, homeAccuracyM: null, homeAddress: null };
  const point = validLatLng(h.latitude, h.longitude);
  if (!point) throw new HttpError(400, "That location doesn't look right");
  return {
    homeLatitude: point.lat,
    homeLongitude: point.lng,
    homeAccuracyM: h.accuracyM != null ? Math.round(h.accuracyM) : null,
    homeAddress: h.address?.trim() || null,
  };
}

router.get("/me/profile", async (req, res): Promise<void> => {
  const { user, profile } = await loadPatient(currentUser(req).id);
  res.json(toProfile(user, profile));
});

const BLOOD_GROUPS = new Set(["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"]);

/** Plain-English 400s for values the generated schema lets through. */
function checkProfileValues(b: {
  name?: string;
  dateOfBirth?: Date;
  bloodGroup?: string;
  heightCm?: number;
  weightKg?: number;
  phone?: string;
  emergencyContactPhone?: string;
}) {
  if (b.name !== undefined && !b.name.trim()) throw new HttpError(400, "Name can't be empty");
  if (b.dateOfBirth) {
    const t = b.dateOfBirth.getTime();
    if (t > Date.now()) throw new HttpError(400, "Date of birth can't be in the future");
    if (b.dateOfBirth.getUTCFullYear() < 1900) throw new HttpError(400, "Check the date of birth");
  }
  if (b.bloodGroup && !BLOOD_GROUPS.has(b.bloodGroup.trim().toUpperCase())) throw new HttpError(400, "Blood group must be one of A+, A-, B+, B-, O+, O-, AB+, AB-");
  if (b.heightCm != null && (b.heightCm < 30 || b.heightCm > 260)) throw new HttpError(400, "Height should be between 30 and 260 cm");
  if (b.weightKg != null && (b.weightKg < 1 || b.weightKg > 400)) throw new HttpError(400, "Weight should be between 1 and 400 kg");
  for (const [label, v] of [["Phone", b.phone], ["Emergency phone", b.emergencyContactPhone]] as const) {
    if (v && v.replace(/\D/g, "").length < 7) throw new HttpError(400, `${label} number looks too short`);
  }
}

router.put("/me/profile", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const body = parseBody(UpdateMyProfileBody, req);
  checkProfileValues(body);
  const { name, phone, dateOfBirth, homeLocation, ...rest } = body;
  if (name !== undefined || phone !== undefined) {
    await db
      .update(usersTable)
      .set({ ...(name !== undefined ? { name: name.trim() } : {}), ...(phone !== undefined ? { phone } : {}) })
      .where(eq(usersTable.id, me.id));
  }
  if (rest.bloodGroup) rest.bloodGroup = rest.bloodGroup.trim().toUpperCase();
  const dob = dateOfBirth ? new Date(dateOfBirth).toISOString().slice(0, 10) : undefined;
  const patch = { ...rest, ...(dob ? { dateOfBirth: dob } : {}), ...homePatch(homeLocation) };
  const { profile: before } = await loadPatient(me.id);
  // A name/phone-only edit leaves nothing to set on the profile row (an empty SET is an SQL error).
  if (Object.keys(patch).length > 0) {
    await db
      .insert(patientProfilesTable)
      .values({ userId: me.id, ...patch })
      .onConflictDoUpdate({ target: patientProfilesTable.userId, set: patch });
  }
  if (patch.onboardingComplete && !before?.onboardingComplete) {
    await addTimelineEvent({
      patientId: me.id,
      occurredAt: new Date(),
      kind: "milestone",
      title: "Health profile completed",
      description: "Conditions, allergies and emergency contact saved.",
      severity: "info",
    });
  }
  const { user, profile } = await loadPatient(me.id);
  res.json(toProfile(user, profile));
});

// ---------- home ----------
router.get("/patient/home", async (req, res): Promise<void> => {
  const me = currentUser(req);
  await ensureTodaySchedule(me.id);
  await resurfaceNudges(me.id);
  const { user, profile } = await loadPatient(me.id);

  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 24 * 3600_000);
  const weekAgo = new Date(start.getTime() - 7 * 24 * 3600_000);

  const [today, family, recentEvents, counts, adherence, openNudges, pendingActions] = await Promise.all([
    db
      .select()
      .from(scheduleItemsTable)
      .where(and(eq(scheduleItemsTable.patientId, me.id), gte(scheduleItemsTable.dueAt, start), lt(scheduleItemsTable.dueAt, end)))
      .orderBy(asc(scheduleItemsTable.dueAt)),
    familyFor(me.id),
    db
      .select()
      .from(timelineEventsTable)
      .where(eq(timelineEventsTable.patientId, me.id))
      .orderBy(desc(timelineEventsTable.occurredAt))
      .limit(4),
    db.execute(sql`
      select
        (select count(*) from records where patient_id = ${me.id})::int as records,
        (select count(*) from medications where patient_id = ${me.id} and active)::int as meds,
        (select count(*) from encounters where patient_id = ${me.id})::int as visits
    `),
    db
      .select({ status: scheduleItemsTable.status, n: sql<number>`count(*)::int` })
      .from(scheduleItemsTable)
      .where(
        and(
          eq(scheduleItemsTable.patientId, me.id),
          eq(scheduleItemsTable.kind, "medication"),
          gte(scheduleItemsTable.dueAt, weekAgo),
          lt(scheduleItemsTable.dueAt, new Date()),
        ),
      )
      .groupBy(scheduleItemsTable.status),
    db.select({ n: sql<number>`count(*)::int` }).from(nudgesTable).where(and(eq(nudgesTable.patientId, me.id), eq(nudgesTable.status, "open"))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(agentActionsTable)
      .where(and(eq(agentActionsTable.userId, me.id), eq(agentActionsTable.status, "pending"))),
  ]);

  const c = (counts.rows[0] ?? {}) as { records?: number; meds?: number; visits?: number };
  const done = adherence.find((a) => a.status === "done")?.n ?? 0;
  const totalDue = adherence.reduce((s, a) => s + a.n, 0);
  const hour = Number(new Date().toLocaleString("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }));
  const part = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  res.json({
    greeting: `${part}, ${user.name.split(" ")[0]}`,
    profile: toProfile(user, profile),
    banners: BANNERS,
    today: today.map(toSchedule),
    family,
    recentEvents: recentEvents.map((e) => toTimelineEvent(e)),
    stats: {
      records: c.records ?? 0,
      activeMedications: c.meds ?? 0,
      visits: c.visits ?? 0,
      adherencePercent: totalDue ? Math.round((done / totalDue) * 100) : 100,
    },
    openNudges: openNudges[0]?.n ?? 0,
    pendingActions: pendingActions[0]?.n ?? 0,
  });
});

// ---------- schedule ----------
router.get("/patient/schedule", async (req, res): Promise<void> => {
  const me = currentUser(req);
  await ensureTodaySchedule(me.id);
  const range = queryString(req, "range") ?? "today";
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const conds = [eq(scheduleItemsTable.patientId, me.id)];
  if (range === "today") conds.push(gte(scheduleItemsTable.dueAt, start), lt(scheduleItemsTable.dueAt, new Date(start.getTime() + 86400_000)));
  if (range === "upcoming") conds.push(gte(scheduleItemsTable.dueAt, new Date()));
  const rows = await db
    .select()
    .from(scheduleItemsTable)
    .where(and(...conds))
    .orderBy(range === "all" ? desc(scheduleItemsTable.dueAt) : asc(scheduleItemsTable.dueAt))
    .limit(200);
  res.json(rows.map(toSchedule));
});

router.post("/patient/schedule", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const body = parseBody(CreateScheduleItemBody, req);
  const [row] = await db
    .insert(scheduleItemsTable)
    .values({ patientId: me.id, kind: body.kind, title: body.title, detail: body.detail ?? null, dueAt: new Date(body.dueAt), source: "user" })
    .returning();
  res.status(201).json(toSchedule(row!));
});

router.patch("/patient/schedule/:id", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const id = idParam(req);
  const body = parseBody(UpdateScheduleItemBody, req);
  const [row] = await db
    .update(scheduleItemsTable)
    .set({
      ...(body.status ? { status: body.status } : {}),
      ...(body.title ? { title: body.title } : {}),
      ...(body.dueAt ? { dueAt: new Date(body.dueAt) } : {}),
    })
    .where(and(eq(scheduleItemsTable.id, id), eq(scheduleItemsTable.patientId, me.id)))
    .returning();
  if (!row) throw notFound("Schedule item not found");
  res.json(toSchedule(row));
});

router.delete("/patient/schedule/:id", async (req, res): Promise<void> => {
  const me = currentUser(req);
  await db.delete(scheduleItemsTable).where(and(eq(scheduleItemsTable.id, idParam(req)), eq(scheduleItemsTable.patientId, me.id)));
  res.status(204).end();
});

// ---------- timeline ----------
router.get("/patient/timeline", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const yearRaw = queryString(req, "year");
  const year = yearRaw ? Number(yearRaw) : null;
  const yearsRes = await db
    .select({ y: sql<number>`extract(year from ${timelineEventsTable.occurredAt})::int` })
    .from(timelineEventsTable)
    .where(eq(timelineEventsTable.patientId, me.id))
    .groupBy(sql`1`)
    .orderBy(sql`1 desc`);
  const conds = [eq(timelineEventsTable.patientId, me.id)];
  if (year && Number.isInteger(year)) {
    conds.push(gte(timelineEventsTable.occurredAt, new Date(Date.UTC(year, 0, 1))), lt(timelineEventsTable.occurredAt, new Date(Date.UTC(year + 1, 0, 1))));
  }
  const rows = await db
    .select({ e: timelineEventsTable, org: organizationsTable.name })
    .from(timelineEventsTable)
    .leftJoin(organizationsTable, eq(organizationsTable.id, timelineEventsTable.organizationId))
    .where(and(...conds))
    .orderBy(desc(timelineEventsTable.occurredAt))
    .limit(500);
  const months = new Map<string, { month: string; label: string; events: ReturnType<typeof toTimelineEvent>[] }>();
  for (const r of rows) {
    const d = r.e.occurredAt;
    const key = d.toISOString().slice(0, 7);
    if (!months.has(key)) {
      months.set(key, { month: key, label: d.toLocaleString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }), events: [] });
    }
    months.get(key)!.events.push(toTimelineEvent(r.e, r.org));
  }
  res.json({ years: yearsRes.map((y) => y.y), months: [...months.values()], total: rows.length });
});

// ---------- medications ----------
router.get("/patient/medications", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const rows = await db
    .select()
    .from(medicationsTable)
    .where(eq(medicationsTable.patientId, me.id))
    .orderBy(desc(medicationsTable.active), asc(medicationsTable.name));
  res.json(rows.map(toMedication));
});

/** "8:00", "08:00", "8 pm", "8:30 AM" -> "HH:MM" (24 h), or null when it isn't a real time. */
function normTime(raw: string): string | null {
  const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*$/i.exec(raw);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const ap = m[3]?.toLowerCase();
  if (ap) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (ap === "pm" ? 12 : 0);
  } else if (m[2] === undefined) return null;
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
/** Lenient: drops anything that isn't a time (used for AI-extracted medicines). */
const validTimes = (t?: string[]) => (t ?? []).map(normTime).filter((x): x is string => !!x);
/** Strict: a time the patient typed wrong is a 400, not silently dropped. */
function typedTimes(t?: string[]) {
  const out: string[] = [];
  for (const x of t ?? []) {
    if (!x.trim()) continue;
    const v = normTime(x);
    if (!v) throw new HttpError(400, `"${x}" isn't a time. Use 24-hour times like 08:00, 20:30`);
    out.push(v);
  }
  return Array.from(new Set(out)).sort();
}
const dateOnly = (d?: string | Date) => (d ? new Date(d).toISOString().slice(0, 10) : null);

router.post("/patient/medications", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const body = parseBody(CreateMedicationBody, req);
  if (!body.name.trim()) throw new HttpError(400, "Enter the medicine name");
  const [row] = await db
    .insert(medicationsTable)
    .values({
      patientId: me.id,
      name: body.name.trim(),
      dosage: body.dosage ?? null,
      frequency: body.frequency ?? null,
      times: typedTimes(body.times),
      instructions: body.instructions ?? null,
      prescribedBy: body.prescribedBy ?? null,
      startDate: dateOnly(body.startDate) ?? new Date().toISOString().slice(0, 10),
      endDate: dateOnly(body.endDate),
      source: "user",
    })
    .returning();
  await addTimelineEvent({
    patientId: me.id,
    occurredAt: new Date(),
    kind: "medication",
    title: `Started ${row!.name}`,
    description: [row!.dosage, row!.frequency].filter(Boolean).join(", ") || null,
    severity: "info",
    refType: "medication",
    refId: row!.id,
  });
  res.status(201).json(toMedication(row!));
});

router.patch("/patient/medications/:id", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const body = parseBody(UpdateMedicationBody, req);
  const [row] = await db
    .update(medicationsTable)
    .set({ ...body, ...(body.times ? { times: typedTimes(body.times) } : {}) })
    .where(and(eq(medicationsTable.id, idParam(req)), eq(medicationsTable.patientId, me.id)))
    .returning();
  if (!row) throw notFound("Medication not found");
  res.json(toMedication(row));
});

router.delete("/patient/medications/:id", async (req, res): Promise<void> => {
  const me = currentUser(req);
  await db.delete(medicationsTable).where(and(eq(medicationsTable.id, idParam(req)), eq(medicationsTable.patientId, me.id)));
  res.status(204).end();
});

// ---------- family ----------
async function familyFor(ownerId: number) {
  const rows = await db
    .select({ link: familyLinksTable, user: usersTable, profile: patientProfilesTable })
    .from(familyLinksTable)
    .innerJoin(usersTable, eq(usersTable.id, familyLinksTable.memberUserId))
    .leftJoin(patientProfilesTable, eq(patientProfilesTable.userId, usersTable.id))
    .where(eq(familyLinksTable.ownerUserId, ownerId))
    .orderBy(asc(familyLinksTable.createdAt));
  return rows.map((r) => ({
    id: r.link.id,
    memberUserId: r.user.id,
    relation: r.link.relation,
    name: r.user.name,
    pulseId: r.user.pulseId ?? "",
    age: ageFromDob(r.profile?.dateOfBirth),
    conditions: r.profile?.conditions ?? [],
    permission: r.link.permission,
    isCaregiver: r.link.isCaregiver,
  }));
}

router.get("/patient/family", async (req, res): Promise<void> => {
  res.json(await familyFor(currentUser(req).id));
});

router.post("/patient/family", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const body = parseBody(AddFamilyMemberBody, req);
  const ident = body.identifier.trim();
  const [member] = await db
    .select()
    .from(usersTable)
    .where(and(eq(usersTable.role, "patient"), or(eq(usersTable.email, ident.toLowerCase()), eq(usersTable.pulseId, parsePulseId(ident)))));
  if (!member) throw new HttpError(404, "No PulseLine account found with that email or Pulse ID. Ask them to sign up first.");
  if (member.id === me.id) throw new HttpError(400, "You can't add yourself");
  const permission = body.permission === "manage" ? "manage" : "view";
  const [link] = await db
    .insert(familyLinksTable)
    .values({ ownerUserId: me.id, memberUserId: member.id, relation: body.relation, permission, isCaregiver: permission === "manage" })
    .onConflictDoNothing()
    .returning();
  if (!link) throw new HttpError(409, `${member.name} is already in your family`);
  await addTimelineEvent({
    patientId: me.id,
    occurredAt: new Date(),
    kind: "family",
    title: `Added ${member.name} (${body.relation})`,
    severity: "info",
  });
  const list = await familyFor(me.id);
  res.status(201).json(list.find((f) => f.id === link.id));
});

router.delete("/patient/family/:id", async (req, res): Promise<void> => {
  const me = currentUser(req);
  await db.delete(familyLinksTable).where(and(eq(familyLinksTable.id, idParam(req)), eq(familyLinksTable.ownerUserId, me.id)));
  res.status(204).end();
});

// ---------- nudges (AI quick prompts) ----------
router.get("/patient/nudges", async (req, res): Promise<void> => {
  const me = currentUser(req);
  await resurfaceNudges(me.id);
  const rows = await db
    .select()
    .from(nudgesTable)
    .where(and(eq(nudgesTable.patientId, me.id), eq(nudgesTable.status, "open")))
    .orderBy(PRIORITY_RANK, desc(nudgesTable.createdAt))
    .limit(20);
  res.json(rows.map(toNudge));
});

router.post("/patient/nudges/:id/respond", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const id = idParam(req);
  const body = parseBody(RespondToNudgeBody, req);
  const [nudge] = await db.select().from(nudgesTable).where(and(eq(nudgesTable.id, id), eq(nudgesTable.patientId, me.id)));
  if (!nudge) throw notFound("Prompt not found");

  if (body.action === "dismiss") {
    // High-priority prompts come back after a few hours; others go away.
    const important = nudge.priority === "high" || nudge.priority === "critical";
    const hours = (await getSettings()).nudgeResurfaceHours;
    const [row] = await db
      .update(nudgesTable)
      .set({ status: "dismissed", resurfaceAt: important ? new Date(Date.now() + hours * 3600_000) : null })
      .where(eq(nudgesTable.id, id))
      .returning();
    res.json(toNudge(row!));
    return;
  }

  const option = nudge.options.find((o) => o.id === body.optionId);
  const answer = body.answer ?? option?.label ?? (body.action === "accept" ? "Okay" : null);
  const positive = body.action === "accept" || (option ? /^(yes|add|ok|done|taken|accept)/i.test(option.id) : false);
  const payload = nudge.payload ?? {};

  // Execute the machine-readable intent attached to the prompt.
  if (positive && payload.action === "add_medications" && Array.isArray(payload.medications)) {
    const meds = payload.medications as { name: string; dosage?: string; frequency?: string; times?: string[] }[];
    for (const m of meds) {
      await db.insert(medicationsTable).values({
        patientId: me.id,
        name: m.name,
        dosage: m.dosage ?? null,
        frequency: m.frequency ?? null,
        times: validTimes(m.times),
        source: "record",
        startDate: new Date().toISOString().slice(0, 10),
      });
    }
    await addTimelineEvent({
      patientId: me.id,
      occurredAt: new Date(),
      kind: "medication",
      title: `Added ${meds.length} medicine${meds.length === 1 ? "" : "s"} from a prescription`,
      description: meds.map((m) => m.name).join(", "),
      severity: "info",
    });
  }
  if (payload.action === "mark_schedule_done" && typeof payload.scheduleItemId === "number") {
    await db
      .update(scheduleItemsTable)
      .set({ status: positive ? "done" : "skipped" })
      .where(and(eq(scheduleItemsTable.id, payload.scheduleItemId), eq(scheduleItemsTable.patientId, me.id)));
  }
  if (payload.action === "log_answer") {
    await addTimelineEvent({
      patientId: me.id,
      occurredAt: new Date(),
      kind: "milestone",
      title: nudge.title,
      description: answer,
      severity: "info",
    });
  }

  const [row] = await db
    .update(nudgesTable)
    .set({ status: body.action === "answer" ? "answered" : "accepted", answer, resurfaceAt: null })
    .where(eq(nudgesTable.id, id))
    .returning();
  res.json(toNudge(row!));
});

// ---------- pulse card ----------
router.get("/patient/pulse-card", async (req, res): Promise<void> => {
  const { user, profile } = await loadPatient(currentUser(req).id);
  res.json({
    pulseId: user.pulseId ?? "",
    name: user.name,
    qrPayload: qrPayloadFor(user.pulseId ?? ""),
    bloodGroup: profile?.bloodGroup ?? null,
    allergies: profile?.allergies ?? [],
    conditions: profile?.conditions ?? [],
    emergencyContactName: profile?.emergencyContactName ?? null,
    emergencyContactPhone: profile?.emergencyContactPhone ?? null,
  });
});

// ---------- visits & care requests ----------
router.get("/patient/visits", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const rows = await db
    .select({ e: encountersTable, org: organizationsTable.name, doctor: usersTable.name })
    .from(encountersTable)
    .leftJoin(organizationsTable, eq(organizationsTable.id, encountersTable.organizationId))
    .leftJoin(usersTable, eq(usersTable.id, encountersTable.doctorId))
    .where(eq(encountersTable.patientId, me.id))
    .orderBy(desc(encountersTable.openedAt));
  res.json(
    rows.map((r) =>
      toEncounter(r.e, { organizationName: r.org, doctorName: r.doctor, patientName: me.name, patientPulseId: me.pulseId ?? "" }),
    ),
  );
});

router.get("/patient/care-requests", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const rows = await db
    .select({ c: careRequestsTable, org: organizationsTable.name })
    .from(careRequestsTable)
    .leftJoin(organizationsTable, eq(organizationsTable.id, careRequestsTable.organizationId))
    .where(eq(careRequestsTable.patientId, me.id))
    .orderBy(desc(careRequestsTable.createdAt));
  res.json(rows.map((r) => toCareRequest(r.c, { patientName: me.name, patientPulseId: me.pulseId ?? "", organizationName: r.org })));
});

router.post("/patient/care-requests", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const body = parseBody(CreateCareRequestBody, req);
  let orgId = body.organizationId ?? null;
  if (orgId) {
    const [org] = await db
      .select({ id: organizationsTable.id })
      .from(organizationsTable)
      .where(and(eq(organizationsTable.id, orgId), eq(organizationsTable.status, "approved")));
    if (!org) throw new HttpError(400, "That organization is not available");
  } else {
    // Default to the patient's preferred hospital, if any.
    const { profile } = await loadPatient(me.id);
    orgId = profile?.preferredOrganizationId ?? null;
  }
  const { request } = await submitCareRequest(me.id, body.message.trim(), orgId);
  let orgName: string | null = null;
  if (request.organizationId) {
    const [o] = await db.select({ name: organizationsTable.name }).from(organizationsTable).where(eq(organizationsTable.id, request.organizationId));
    orgName = o?.name ?? null;
  }
  res.status(201).json(toCareRequest(request, { patientName: me.name, patientPulseId: me.pulseId ?? "", organizationName: orgName }));
});

export default router;
