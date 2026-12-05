import {
  nudgesTable,
  db,
  emergenciesTable,
  emergencyAudioTable,
  emergencyOffersTable,
  medicationsTable,
  organizationsTable,
  type EmergencyOfferRow,
  type EmergencyRow,
  type OrganizationRow,
  type TriageData,
  type UserRow,
} from "@workspace/db";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { ruleTriage, triage } from "../ai/guardrails";
import { KeyMissingError, chat } from "../ai/groq";
import { Trace } from "../ai/tracer";
import { transcribe } from "../ai/voice";
import { HttpError, ageFromDob, iso, notFound } from "../lib/http";
import { logger } from "../lib/logger";
import { directionsUrl, hoursLabel, isOpenNow, locatePatient, nearbyOrganizations, type LatLng } from "./geo";
import { addTimelineEvent, createNudge, loadPatient, patientContextText } from "./patient";
import { toOrg, toUser } from "./realtime";
import { getSettings } from "./settings";

/**
 * Only the newest emergency alert should sit on the patient's home: an old
 * "No hospital could accept" next to a live SOS reads as a contradiction.
 */
export async function retireEmergencyNudges(patientId: number) {
  await db
    .update(nudgesTable)
    // Clear resurfaceAt too: a dismissed critical alert is scheduled to come back, and a
    // superseded one must stay gone (also covers snoozed ones).
    .set({ status: "dismissed", resurfaceAt: null })
    .where(
      and(
        eq(nudgesTable.patientId, patientId),
        eq(nudgesTable.sourceAgent, "emergency"),
        sql`(${nudgesTable.status} = 'open' or (${nudgesTable.status} in ('dismissed','snoozed') and ${nudgesTable.resurfaceAt} is not null))`,
      ),
    );
}

/**
 * Emergency SOS dispatch.
 *
 *  1. The patient holds the SOS button and speaks. The recording is kept as
 *     proof, transcribed, and checked by the deterministic red-flag rules
 *     first, then AI triage.
 *  2. Emergencies are offered to the nearest approved hospitals, up to
 *     OFFER_PARALLEL at a time. Each offer lives OFFER_TTL_MS (2 minutes).
 *  3. A decline or timeout immediately rolls the slot to the next-nearest
 *     hospital. The first hospital to accept wins (row lock + conditional
 *     update) and every other open offer is withdrawn.
 *  4. If every hospital in range declines or times out the patient is told to
 *     call 108/112 (status "unanswered").
 */
export const OFFER_TTL_MS = 120_000;
export const OFFER_PARALLEL = 3;
const MAX_RADIUS_KM = 60;
const ACTIVE = ["dispatching", "accepted"];

export type HospitalCard = {
  id: number;
  name: string;
  type: string;
  address: string | null;
  city: string;
  phone: string;
  distanceKm: number | null;
  openNow: boolean;
  open24x7: boolean;
  hours: string | null;
  latitude: number | null;
  longitude: number | null;
  directionsUrl: string;
};

export function toHospitalCard(o: OrganizationRow, distanceKm: number | null = null): HospitalCard {
  return {
    id: o.id,
    name: o.name,
    type: o.type,
    address: o.address,
    city: o.city,
    phone: o.phone,
    distanceKm,
    openNow: isOpenNow(o),
    open24x7: o.open24x7,
    hours: hoursLabel(o),
    latitude: o.latitude,
    longitude: o.longitude,
    directionsUrl: directionsUrl(o),
  };
}

// ------------------------------------------------------------------ DTOs

export async function patientEmergencyDto(e: EmergencyRow) {
  const offers = await db
    .select({ o: emergencyOffersTable, org: organizationsTable })
    .from(emergencyOffersTable)
    .innerJoin(organizationsTable, eq(organizationsTable.id, emergencyOffersTable.organizationId))
    .where(eq(emergencyOffersTable.emergencyId, e.id))
    .orderBy(asc(emergencyOffersTable.rank));
  const accepted = offers.find((x) => x.o.status === "accepted");
  return {
    id: e.id,
    status: e.status as "triaged" | "dispatching" | "accepted" | "unanswered" | "cancelled" | "resolved",
    source: e.source,
    transcript: e.transcript,
    triage: e.triage ?? null,
    hasAudio: e.hasAudio > 0,
    careRequestId: e.careRequestId,
    location: e.latitude != null && e.longitude != null ? { latitude: e.latitude, longitude: e.longitude, source: e.locationSource } : null,
    pendingCount: offers.filter((x) => x.o.status === "pending").length,
    contactedCount: offers.length,
    offers: offers.map((x) => ({
      organizationId: x.org.id,
      organizationName: x.org.name,
      distanceKm: x.o.distanceKm,
      status: x.o.status as "pending" | "accepted" | "declined" | "expired" | "withdrawn",
      expiresAt: iso(x.o.expiresAt)!,
    })),
    acceptedHospital: accepted ? toHospitalCard(accepted.org, accepted.o.distanceKm) : null,
    acceptedAt: iso(e.acceptedAt),
    createdAt: iso(e.createdAt)!,
    closedAt: iso(e.closedAt),
  };
}

async function patientBriefFor(patientId: number) {
  const { user, profile } = await loadPatient(patientId);
  const meds = await db
    .select({ name: medicationsTable.name, dosage: medicationsTable.dosage })
    .from(medicationsTable)
    .where(and(eq(medicationsTable.patientId, patientId), eq(medicationsTable.active, true)));
  return {
    name: user.name,
    pulseId: user.pulseId ?? "",
    phone: user.phone,
    age: ageFromDob(profile?.dateOfBirth),
    gender: profile?.gender ?? null,
    bloodGroup: profile?.bloodGroup ?? null,
    conditions: profile?.conditions ?? [],
    allergies: profile?.allergies ?? [],
    medications: meds.map((m) => [m.name, m.dosage].filter(Boolean).join(" ")),
    emergencyContactName: profile?.emergencyContactName ?? null,
    emergencyContactPhone: profile?.emergencyContactPhone ?? null,
  };
}

export async function orgOfferDtos(rows: { o: EmergencyOfferRow; e: EmergencyRow }[], orgId: number) {
  if (!rows.length) return [];
  const acceptedOrgIds = [...new Set(rows.map((r) => r.e.acceptedOrganizationId).filter((x): x is number => !!x))];
  const names = acceptedOrgIds.length
    ? await db.select({ id: organizationsTable.id, name: organizationsTable.name }).from(organizationsTable).where(inArray(organizationsTable.id, acceptedOrgIds))
    : [];
  const nameById = new Map(names.map((n) => [n.id, n.name]));
  const briefs = new Map<number, Awaited<ReturnType<typeof patientBriefFor>>>();
  const out = [];
  for (const { o, e } of rows) {
    if (!briefs.has(e.patientId)) briefs.set(e.patientId, await patientBriefFor(e.patientId));
    const loc = e.latitude != null && e.longitude != null ? { latitude: e.latitude, longitude: e.longitude, source: e.locationSource } : null;
    out.push({
      offerId: o.id,
      status: o.status as "pending" | "accepted" | "declined" | "expired" | "withdrawn",
      distanceKm: o.distanceKm,
      offeredAt: iso(o.offeredAt)!,
      expiresAt: iso(o.expiresAt)!,
      respondedAt: iso(o.respondedAt),
      emergency: {
        id: e.id,
        status: e.status,
        transcript: e.transcript,
        triage: e.triage ?? null,
        aiBrief: e.aiBrief,
        hasAudio: e.hasAudio > 0,
        createdAt: iso(e.createdAt)!,
        acceptedByUs: e.acceptedOrganizationId === orgId,
        acceptedByName: e.acceptedOrganizationId ? (nameById.get(e.acceptedOrganizationId) ?? null) : null,
      },
      patient: briefs.get(e.patientId)!,
      location: loc ? { ...loc, mapsUrl: `https://www.google.com/maps/search/?api=1&query=${loc.latitude},${loc.longitude}` } : null,
    });
  }
  return out;
}

export async function listOrgOffers(orgId: number, scope: "active" | "all") {
  const conds = [eq(emergencyOffersTable.organizationId, orgId)];
  if (scope === "active") conds.push(eq(emergencyOffersTable.status, "pending"), eq(emergenciesTable.status, "dispatching"));
  const rows = await db
    .select({ o: emergencyOffersTable, e: emergenciesTable })
    .from(emergencyOffersTable)
    .innerJoin(emergenciesTable, eq(emergenciesTable.id, emergencyOffersTable.emergencyId))
    .where(and(...conds))
    .orderBy(desc(emergencyOffersTable.offeredAt))
    .limit(scope === "active" ? 20 : 100);
  return orgOfferDtos(rows, orgId);
}

// ------------------------------------------------------------------ notify

async function notifyPatient(emergencyId: number) {
  const [e] = await db.select().from(emergenciesTable).where(eq(emergenciesTable.id, emergencyId));
  if (e) toUser(e.patientId, { type: "emergency.status", emergencyId: e.id, status: e.status });
}

// ------------------------------------------------------------------ dispatch

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Every state change of one emergency (dispatch top-up, accept, decline,
 * expiry, cancel) runs inside a transaction holding this lock, so they are
 * strictly ordered. Notifications are sent only after the transaction commits.
 */
async function lockEmergency(tx: Tx, emergencyId: number) {
  await tx.execute(sql`select pg_advisory_xact_lock(${7_100_000 + emergencyId})`);
}

/**
 * Keeps up to OFFER_PARALLEL pending offers open, nearest first. Serialized
 * per emergency with an advisory lock so concurrent declines/timeouts can't
 * over-offer.
 */
export async function topUpOffers(emergencyId: number): Promise<void> {
  const created: { orgId: number; offerId: number }[] = [];
  let unanswered = false;
  await db.transaction(async (tx) => {
    await lockEmergency(tx, emergencyId);
    const [e] = await tx.select().from(emergenciesTable).where(eq(emergenciesTable.id, emergencyId));
    if (!e || e.status !== "dispatching") return;
    const offers = await tx.select().from(emergencyOffersTable).where(eq(emergencyOffersTable.emergencyId, emergencyId));
    const pending = offers.filter((o) => o.status === "pending").length;
    const offered = new Set(offers.map((o) => o.organizationId));
    const { profile } = await loadPatient(e.patientId);
    const from = e.latitude != null && e.longitude != null ? { lat: e.latitude, lng: e.longitude } : null;
    const candidates = (await nearbyOrganizations(from, { emergencyOnly: true, preferredId: profile?.preferredOrganizationId }))
      .filter((c) => !offered.has(c.org.id))
      .filter((c) => c.distanceKm == null || c.distanceKm <= MAX_RADIUS_KM);
    const next = candidates.slice(0, Math.max(0, OFFER_PARALLEL - pending));
    let rank = offers.length;
    for (const c of next) {
      const [row] = await tx
        .insert(emergencyOffersTable)
        .values({
          emergencyId,
          organizationId: c.org.id,
          rank: ++rank,
          distanceKm: c.distanceKm,
          expiresAt: new Date(Date.now() + OFFER_TTL_MS),
        })
        .onConflictDoNothing()
        .returning();
      if (row) created.push({ orgId: c.org.id, offerId: row.id });
    }
    if (pending === 0 && created.length === 0) {
      unanswered = true;
      await tx.update(emergenciesTable).set({ status: "unanswered", closedAt: new Date() }).where(eq(emergenciesTable.id, emergencyId));
    }
  });
  for (const c of created) toOrg(c.orgId, { type: "emergency.offer", emergencyId, offerId: c.offerId });
  if (unanswered) {
    const [e] = await db.select().from(emergenciesTable).where(eq(emergenciesTable.id, emergencyId));
    if (e) {
      await retireEmergencyNudges(e.patientId);
      await createNudge({
        patientId: e.patientId,
        kind: "alert",
        title: "No hospital could accept. Call 108 now",
        body: "We could not reach a hospital in time. Please call 108 (ambulance) or 112.",
        priority: "critical",
        options: [{ id: "ok", label: "Okay" }],
        sourceAgent: "emergency",
        dedupeKey: `emergency-unanswered-${e.id}`,
      });
    }
  }
  if (created.length || unanswered) await notifyPatient(emergencyId);
}

function fallbackBrief(b: Awaited<ReturnType<typeof patientBriefFor>>, message: string, t: TriageData | null) {
  const who = [b.name, b.age != null ? `${b.age}y` : null, b.gender].filter(Boolean).join(", ");
  return [
    `${who}. Reports: "${message || "SOS pressed, no words captured"}".`,
    t ? `Triage: ${t.urgency}${t.redFlags.length ? ` (${t.redFlags.join(", ")})` : ""}.` : "",
    `Conditions: ${b.conditions.join(", ") || "none recorded"}. Allergies: ${b.allergies.join(", ") || "none recorded"}.`,
    `Medicines: ${b.medications.join(", ") || "none recorded"}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Writes an AI clinical brief in the background and pushes it to hospitals already holding an offer. */
async function improveBrief(emergencyId: number) {
  const [e] = await db.select().from(emergenciesTable).where(eq(emergenciesTable.id, emergencyId));
  if (!e) return;
  const trace = new Trace("emergency_brief", "sos", e.patientId, e.transcript ?? "SOS");
  try {
    const ctx = await patientContextText(e.patientId);
    const out = await trace.step("brief", "Emergency brief for hospitals", () =>
      chat(
        trace,
        [
          {
            role: "system",
            content:
              "Write a 2-3 sentence emergency intake brief for an ER team receiving an SOS: who, what they said, the most relevant history, allergies and medicines that matter right now. Plain text, no preamble, no diagnosis.",
          },
          { role: "user", content: `Patient:\n${ctx}\n\nSOS words: ${e.transcript || "(none captured)"}\nTriage: ${e.triage?.urgency ?? "unknown"} ${e.triage?.redFlags?.join(", ") ?? ""}` },
        ],
        { purpose: "emergency_brief", fast: true, maxTokens: 220 },
      ),
    );
    await db.update(emergenciesTable).set({ aiBrief: out.content.trim() }).where(eq(emergenciesTable.id, emergencyId));
    const offers = await db.select().from(emergencyOffersTable).where(eq(emergencyOffersTable.emergencyId, emergencyId));
    for (const o of offers) toOrg(o.organizationId, { type: "emergency.updated", emergencyId });
  } catch (err) {
    if (!(err instanceof KeyMissingError)) logger.warn({ err: String(err) }, "Emergency brief failed");
  } finally {
    await trace.finish({ output: "brief", safetyFlag: e.triage?.guardrail ?? null }).catch(() => undefined);
  }
}

async function beginDispatch(e: EmergencyRow) {
  const b = await patientBriefFor(e.patientId);
  const started = await db.transaction(async (tx) => {
    await lockEmergency(tx, e.id);
    const [row] = await tx
      .update(emergenciesTable)
      .set({ status: "dispatching", aiBrief: fallbackBrief(b, e.transcript ?? "", e.triage ?? null) })
      .where(and(eq(emergenciesTable.id, e.id), inArray(emergenciesTable.status, ["dispatching", "triaged"])))
      .returning();
    return !!row;
  });
  if (!started) return;
  await addTimelineEvent({
    patientId: e.patientId,
    occurredAt: new Date(),
    kind: "care_request",
    title: "Emergency SOS sent to nearby hospitals",
    description: e.transcript?.slice(0, 200) ?? null,
    severity: "critical",
    refType: "emergency",
    refId: e.id,
  });
  await topUpOffers(e.id);
  void improveBrief(e.id);
}

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

export type SosInput = {
  patientId: number;
  audio?: { data: Buffer; mime: string } | null;
  text?: string | null;
  gps?: LatLng | null;
  source?: "sos" | "agent";
  /** Skip triage: the patient (or an approved agent action) explicitly asked to alert hospitals. */
  force?: boolean;
};

/**
 * Entry point for the hold-for-help button and the raise_emergency tool.
 * Returns the emergency (dispatched, or "triaged" with a linked care request).
 */
export async function raiseSos(input: SosInput) {
  const keyMissing = new Set<string>();
  let transcript: string | null = null;
  if (input.audio?.data.length) {
    try {
      transcript = (await transcribe(input.audio.data, input.audio.mime)).text || null;
    } catch (err) {
      if (err instanceof KeyMissingError) keyMissing.add(err.envVar);
      else logger.warn({ err: String(err) }, "SOS transcription failed");
    }
  }
  const message = [transcript, input.text?.trim()].filter(Boolean).join(" ").trim();
  const settings = await getSettings();
  const trace = new Trace("sos_triage", input.source ?? "sos", input.patientId, message || "(SOS, no words)");

  let result: TriageData;
  if (input.force) {
    result = ruleTriage(message) ?? {
      urgency: "emergency",
      rationale: "Patient asked to alert hospitals.",
      redFlags: [],
      recommendedAction: "Call 108 (ambulance) if the situation worsens.",
      specialty: "Emergency",
      confidence: 0.9,
      guardrail: "sos_confirmed",
    };
    result = { ...result, urgency: "emergency" };
    trace.note("guardrail", "Patient confirmed emergency", "ok", result.guardrail ?? undefined);
  } else if (!message) {
    // SOS held but nothing could be understood: safer to treat as an emergency.
    result = {
      urgency: "emergency",
      rationale: "SOS pressed and the voice note could not be transcribed.",
      redFlags: ["SOS without transcript"],
      recommendedAction: "Call 108 (ambulance) or 112 if you can.",
      specialty: "Emergency",
      confidence: 0.6,
      guardrail: "sos_no_transcript",
    };
    trace.note("guardrail", "SOS without words", "ok", "treated as emergency");
  } else {
    const ctx = await patientContextText(input.patientId);
    const t = await withTimeout(triage(trace, message, ctx, settings.triageGuardrails), 9000);
    result = t ?? {
      urgency: "emergency",
      rationale: "Triage took too long; an SOS is treated as an emergency.",
      redFlags: [],
      recommendedAction: "Call 108 (ambulance) or 112 if you can.",
      specialty: "Emergency",
      confidence: 0.5,
      guardrail: "sos_triage_timeout",
    };
  }
  for (const k of trace.keyMissing) keyMissing.add(k);

  const loc = await locatePatient(input.patientId, input.gps ?? null);
  const [e] = await db
    .insert(emergenciesTable)
    .values({
      patientId: input.patientId,
      status: result.urgency === "emergency" ? "dispatching" : "triaged",
      source: input.source ?? "sos",
      transcript: message || null,
      triage: result,
      latitude: loc?.lat ?? null,
      longitude: loc?.lng ?? null,
      locationSource: loc?.source ?? "none",
      hasAudio: input.audio?.data.length ? 1 : 0,
    })
    .returning();
  await retireEmergencyNudges(input.patientId);
  if (input.audio?.data.length) {
    await db.insert(emergencyAudioTable).values({ emergencyId: e!.id, mime: input.audio.mime || "audio/webm", data: input.audio.data });
  }
  await trace.finish({ output: JSON.stringify({ emergencyId: e!.id, urgency: result.urgency }), safetyFlag: result.guardrail ?? null });

  let careRequestId: number | null = null;
  if (result.urgency === "emergency") {
    await beginDispatch(e!);
  } else {
    const { submitCareRequest } = await import("../ai/tools");
    const { profile } = await loadPatient(input.patientId);
    const out = await submitCareRequest(input.patientId, message, profile?.preferredOrganizationId ?? null, result);
    careRequestId = out.request.id;
    await db.update(emergenciesTable).set({ careRequestId, closedAt: new Date() }).where(eq(emergenciesTable.id, e!.id));
  }
  const [fresh] = await db.select().from(emergenciesTable).where(eq(emergenciesTable.id, e!.id));
  return { emergency: await patientEmergencyDto(fresh!), transcript, keyMissing: [...keyMissing] };
}

export async function getPatientEmergency(patientId: number, id: number) {
  const [e] = await db.select().from(emergenciesTable).where(and(eq(emergenciesTable.id, id), eq(emergenciesTable.patientId, patientId)));
  if (!e) throw notFound("Emergency not found");
  return e;
}

export async function listPatientEmergencies(patientId: number) {
  const rows = await db
    .select()
    .from(emergenciesTable)
    .where(eq(emergenciesTable.patientId, patientId))
    .orderBy(desc(emergenciesTable.createdAt))
    .limit(10);
  return Promise.all(rows.map(patientEmergencyDto));
}

/** "It is an emergency": dispatch an SOS that triage judged non-urgent. */
export async function escalateEmergency(patientId: number, id: number) {
  const e = await getPatientEmergency(patientId, id);
  if (e.status !== "triaged") throw new HttpError(409, `This SOS is already ${e.status}`);
  const t: TriageData = {
    ...(e.triage ?? { rationale: "", redFlags: [], recommendedAction: "Call 108 if it gets worse.", confidence: 0.9 }),
    urgency: "emergency",
    rationale: `Patient escalated to an emergency. ${e.triage?.rationale ?? ""}`.trim(),
    guardrail: "sos_confirmed",
  };
  await db.update(emergenciesTable).set({ triage: t, closedAt: null }).where(eq(emergenciesTable.id, e.id));
  await beginDispatch({ ...e, triage: t });
  const [fresh] = await db.select().from(emergenciesTable).where(eq(emergenciesTable.id, e.id));
  return patientEmergencyDto(fresh!);
}

async function withdrawPending(tx: Tx, emergencyId: number, exceptOfferId?: number) {
  return tx
    .update(emergencyOffersTable)
    .set({ status: "withdrawn", respondedAt: new Date() })
    .where(
      and(
        eq(emergencyOffersTable.emergencyId, emergencyId),
        eq(emergencyOffersTable.status, "pending"),
        exceptOfferId ? sql`${emergencyOffersTable.id} <> ${exceptOfferId}` : sql`true`,
      ),
    )
    .returning();
}

export async function cancelEmergency(patientId: number, id: number) {
  await getPatientEmergency(patientId, id);
  const { prev, withdrawn } = await db.transaction(async (tx) => {
    await lockEmergency(tx, id);
    const [cur] = await tx.select().from(emergenciesTable).where(eq(emergenciesTable.id, id));
    if (!cur || !ACTIVE.includes(cur.status)) throw new HttpError(409, `This SOS is already ${cur?.status ?? "closed"}`);
    await tx.update(emergenciesTable).set({ status: "cancelled", closedAt: new Date() }).where(eq(emergenciesTable.id, id));
    return { prev: cur, withdrawn: await withdrawPending(tx, id) };
  });
  for (const o of withdrawn) toOrg(o.organizationId, { type: "emergency.cancelled", emergencyId: id, offerId: o.id });
  if (prev.acceptedOrganizationId) toOrg(prev.acceptedOrganizationId, { type: "emergency.cancelled", emergencyId: id });
  await addTimelineEvent({
    patientId,
    occurredAt: new Date(),
    kind: "care_request",
    title: "Emergency SOS cancelled",
    severity: "info",
    refType: "emergency",
    refId: id,
  });
  await notifyPatient(id);
  const [fresh] = await db.select().from(emergenciesTable).where(eq(emergenciesTable.id, id));
  return patientEmergencyDto(fresh!);
}

// ------------------------------------------------------------------ hospital side

async function loadOffer(user: UserRow, offerId: number) {
  if (!user.organizationId) throw new HttpError(403, "Not part of an organization");
  const [row] = await db
    .select({ o: emergencyOffersTable, e: emergenciesTable })
    .from(emergencyOffersTable)
    .innerJoin(emergenciesTable, eq(emergenciesTable.id, emergencyOffersTable.emergencyId))
    .where(and(eq(emergencyOffersTable.id, offerId), eq(emergencyOffersTable.organizationId, user.organizationId)));
  if (!row) throw notFound("Emergency request not found");
  return row;
}

export async function acceptOffer(user: UserRow, offerId: number) {
  const { o } = await loadOffer(user, offerId);
  const orgId = user.organizationId!;
  let won = false;
  let withdrawn: { id: number; organizationId: number }[] = [];
  await db.transaction(async (tx) => {
    await lockEmergency(tx, o.emergencyId);
    const [offer] = await tx.select().from(emergencyOffersTable).where(eq(emergencyOffersTable.id, offerId));
    if (!offer || offer.status !== "pending") return;
    const [e] = await tx
      .update(emergenciesTable)
      .set({ status: "accepted", acceptedOrganizationId: orgId, acceptedById: user.id, acceptedAt: new Date() })
      .where(and(eq(emergenciesTable.id, o.emergencyId), eq(emergenciesTable.status, "dispatching")))
      .returning();
    if (!e) return;
    await tx
      .update(emergencyOffersTable)
      .set({ status: "accepted", respondedById: user.id, respondedAt: new Date() })
      .where(eq(emergencyOffersTable.id, offerId));
    withdrawn = await withdrawPending(tx, o.emergencyId, offerId);
    won = true;
  });
  if (!won) {
    const [cur] = await db.select().from(emergenciesTable).where(eq(emergenciesTable.id, o.emergencyId));
    throw new HttpError(409, cur?.status === "accepted" ? "Another hospital already accepted this emergency" : `This request is no longer open (${cur?.status ?? "closed"})`);
  }
  for (const w of withdrawn) toOrg(w.organizationId, { type: "emergency.withdrawn", emergencyId: o.emergencyId, offerId: w.id });
  const [org] = await db.select().from(organizationsTable).where(eq(organizationsTable.id, orgId));
  const [e] = await db.select().from(emergenciesTable).where(eq(emergenciesTable.id, o.emergencyId));
  await addTimelineEvent({
    patientId: e!.patientId,
    occurredAt: new Date(),
    kind: "care_request",
    title: `${org!.name} accepted your emergency`,
    description: `Help is on the way. Hospital phone: ${org!.phone}`,
    severity: "critical",
    refType: "emergency",
    refId: e!.id,
    organizationId: orgId,
  });
  await retireEmergencyNudges(e!.patientId);
  await createNudge({
    patientId: e!.patientId,
    kind: "alert",
    title: `${org!.name} accepted. Help is on the way`,
    body: `Call them on ${org!.phone} if you need to.`,
    priority: "critical",
    options: [{ id: "ok", label: "Okay" }],
    sourceAgent: "emergency",
    dedupeKey: `emergency-accepted-${e!.id}`,
  });
  toOrg(orgId, { type: "emergency.accepted", emergencyId: o.emergencyId, offerId });
  await notifyPatient(o.emergencyId);
  const [row] = await db
    .select({ o: emergencyOffersTable, e: emergenciesTable })
    .from(emergencyOffersTable)
    .innerJoin(emergenciesTable, eq(emergenciesTable.id, emergencyOffersTable.emergencyId))
    .where(eq(emergencyOffersTable.id, offerId));
  return (await orgOfferDtos([row!], orgId))[0]!;
}

export async function declineOffer(user: UserRow, offerId: number, reason?: string | null) {
  const { o } = await loadOffer(user, offerId);
  const row = await db.transaction(async (tx) => {
    await lockEmergency(tx, o.emergencyId);
    const [r] = await tx
      .update(emergencyOffersTable)
      .set({ status: "declined", declineReason: reason?.slice(0, 200) || null, respondedById: user.id, respondedAt: new Date() })
      .where(and(eq(emergencyOffersTable.id, offerId), eq(emergencyOffersTable.status, "pending")))
      .returning();
    return r;
  });
  if (!row) throw new HttpError(409, "This request is no longer open");
  toOrg(o.organizationId, { type: "emergency.declined", emergencyId: o.emergencyId, offerId });
  await topUpOffers(o.emergencyId);
  await notifyPatient(o.emergencyId);
  const [fresh] = await db
    .select({ o: emergencyOffersTable, e: emergenciesTable })
    .from(emergencyOffersTable)
    .innerJoin(emergenciesTable, eq(emergenciesTable.id, emergencyOffersTable.emergencyId))
    .where(eq(emergencyOffersTable.id, offerId));
  return (await orgOfferDtos([fresh!], o.organizationId))[0]!;
}

export async function resolveEmergency(user: UserRow, emergencyId: number) {
  if (!user.organizationId) throw new HttpError(403, "Not part of an organization");
  const [e] = await db
    .update(emergenciesTable)
    .set({ status: "resolved", closedAt: new Date() })
    .where(and(eq(emergenciesTable.id, emergencyId), eq(emergenciesTable.acceptedOrganizationId, user.organizationId), eq(emergenciesTable.status, "accepted")))
    .returning();
  if (!e) {
    const [exists] = await db.select({ id: emergenciesTable.id }).from(emergenciesTable).where(eq(emergenciesTable.id, emergencyId));
    if (!exists) throw new HttpError(404, "Emergency not found");
    throw new HttpError(409, "Only the accepting hospital can close an active emergency");
  }
  await notifyPatient(emergencyId);
  toOrg(user.organizationId, { type: "emergency.resolved", emergencyId });
}

/** Audio proof: the patient, or staff at a hospital that received the offer. */
export async function emergencyAudioFor(user: UserRow, emergencyId: number) {
  const [e] = await db.select().from(emergenciesTable).where(eq(emergenciesTable.id, emergencyId));
  if (!e) throw notFound("Emergency not found");
  if (e.patientId !== user.id) {
    if (!user.organizationId) throw new HttpError(403, "No access to this recording");
    const [offer] = await db
      .select({ id: emergencyOffersTable.id })
      .from(emergencyOffersTable)
      .where(and(eq(emergencyOffersTable.emergencyId, emergencyId), eq(emergencyOffersTable.organizationId, user.organizationId)));
    if (!offer) throw new HttpError(403, "No access to this recording");
  }
  const [a] = await db.select().from(emergencyAudioTable).where(eq(emergencyAudioTable.emergencyId, emergencyId));
  if (!a) throw notFound("No recording for this emergency");
  return a;
}

// ------------------------------------------------------------------ expiry sweep

/** Expires overdue offers and rolls them to the next hospital. Safe across replicas. */
export async function sweepExpiredOffers() {
  const due = await db
    .selectDistinct({ emergencyId: emergencyOffersTable.emergencyId })
    .from(emergencyOffersTable)
    .where(and(eq(emergencyOffersTable.status, "pending"), sql`${emergencyOffersTable.expiresAt} < now()`));
  for (const { emergencyId } of due) {
    const expired = await db.transaction(async (tx) => {
      await lockEmergency(tx, emergencyId);
      return tx
        .update(emergencyOffersTable)
        .set({ status: "expired", respondedAt: new Date() })
        .where(and(eq(emergencyOffersTable.emergencyId, emergencyId), eq(emergencyOffersTable.status, "pending"), sql`${emergencyOffersTable.expiresAt} < now()`))
        .returning();
    });
    if (!expired.length) continue;
    for (const o of expired) toOrg(o.organizationId, { type: "emergency.expired", emergencyId, offerId: o.id });
    await topUpOffers(emergencyId);
    await notifyPatient(emergencyId);
  }
}

export function startEmergencySweeper() {
  const timer = setInterval(() => {
    sweepExpiredOffers().catch((err) => logger.warn({ err: String(err) }, "Emergency sweep failed"));
  }, 3000);
  timer.unref();
}

