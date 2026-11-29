import {
  careRequestsTable,
  db,
  medicationsTable,
  organizationsTable,
  scheduleItemsTable,
  timelineEventsTable,
  type TriageData,
} from "@workspace/db";
import { and, asc, desc, eq, gte, ilike, or } from "drizzle-orm";
import { addTimelineEvent, loadPatient } from "../services/patient";
import { retrieve } from "./rag";
import { triage } from "./guardrails";
import { Trace } from "./tracer";
import { getSettings } from "../services/settings";

/**
 * PulseLine tool registry — exposed to the LangGraph agents AND over the
 * Model Context Protocol endpoint (/api/mcp). Read tools run immediately;
 * write tools never run on their own: the agent proposes them and a human
 * approves (human-in-the-loop) before `executeTool` is called.
 */
export type ToolContext = { patientId: number; actorId: number };

export type ToolDef = {
  name: string;
  description: string;
  audience: "patient" | "doctor" | "system";
  requiresApproval: boolean;
  risk: "low" | "medium" | "high";
  inputSchema: Record<string, unknown>;
  /** Human-readable title for the approval card. */
  title?: (args: Record<string, unknown>) => string;
  run: (ctx: ToolContext, args: Record<string, unknown>) => Promise<string>;
};

const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : v == null ? fallback : String(v));

function nextDueAt(timeOrIso: string): Date {
  const d = new Date(timeOrIso);
  if (!Number.isNaN(d.getTime()) && /\d{4}-\d{2}-\d{2}/.test(timeOrIso)) return d;
  const m = timeOrIso.match(/(\d{1,2}):(\d{2})/);
  const due = new Date();
  if (m) {
    due.setHours(Number(m[1]), Number(m[2]), 0, 0);
    if (due.getTime() < Date.now()) due.setDate(due.getDate() + 1);
  } else {
    due.setHours(due.getHours() + 1, 0, 0, 0);
  }
  return due;
}

export const TOOLS: ToolDef[] = [
  {
    name: "get_profile",
    description: "Get the patient's profile: age, conditions, allergies, blood group, emergency contact.",
    audience: "patient",
    requiresApproval: false,
    risk: "low",
    inputSchema: { type: "object", properties: {} },
    run: async (ctx) => {
      const { user, profile } = await loadPatient(ctx.patientId);
      return JSON.stringify({
        name: user.name,
        pulseId: user.pulseId,
        conditions: profile?.conditions ?? [],
        allergies: profile?.allergies ?? [],
        bloodGroup: profile?.bloodGroup,
        city: profile?.city,
      });
    },
  },
  {
    name: "search_records",
    description: "Search the patient's uploaded health records and past visits (semantic search).",
    audience: "patient",
    requiresApproval: false,
    risk: "low",
    inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    run: async (ctx, args) => {
      const { passages, backend } = await retrieve(ctx.patientId, str(args.query), 4);
      return JSON.stringify({ backend, results: passages.map((p) => ({ title: p.title, text: p.text.slice(0, 400) })) });
    },
  },
  {
    name: "list_medications",
    description: "List the patient's active medications with dosage and timing.",
    audience: "patient",
    requiresApproval: false,
    risk: "low",
    inputSchema: { type: "object", properties: {} },
    run: async (ctx) => {
      const meds = await db
        .select()
        .from(medicationsTable)
        .where(and(eq(medicationsTable.patientId, ctx.patientId), eq(medicationsTable.active, true)));
      return JSON.stringify(meds.map((m) => ({ name: m.name, dosage: m.dosage, frequency: m.frequency, times: m.times })));
    },
  },
  {
    name: "get_schedule",
    description: "Get upcoming scheduled tasks, appointments and medication doses.",
    audience: "patient",
    requiresApproval: false,
    risk: "low",
    inputSchema: { type: "object", properties: {} },
    run: async (ctx) => {
      const since = new Date();
      since.setHours(0, 0, 0, 0);
      const items = await db
        .select()
        .from(scheduleItemsTable)
        .where(and(eq(scheduleItemsTable.patientId, ctx.patientId), gte(scheduleItemsTable.dueAt, since)))
        .orderBy(asc(scheduleItemsTable.dueAt))
        .limit(15);
      return JSON.stringify(items.map((i) => ({ title: i.title, kind: i.kind, dueAt: i.dueAt, status: i.status })));
    },
  },
  {
    name: "get_timeline",
    description: "Get the most recent events on the patient's Pulse Line (health journey).",
    audience: "patient",
    requiresApproval: false,
    risk: "low",
    inputSchema: { type: "object", properties: {} },
    run: async (ctx) => {
      const events = await db
        .select()
        .from(timelineEventsTable)
        .where(eq(timelineEventsTable.patientId, ctx.patientId))
        .orderBy(desc(timelineEventsTable.occurredAt))
        .limit(12);
      return JSON.stringify(events.map((e) => ({ when: e.occurredAt.toISOString().slice(0, 10), kind: e.kind, title: e.title })));
    },
  },
  {
    name: "find_organizations",
    description: "Find approved hospitals, clinics, diagnostic centres or pharmacies on PulseLine.",
    audience: "patient",
    requiresApproval: false,
    risk: "low",
    inputSchema: {
      type: "object",
      properties: { type: { type: "string", enum: ["hospital", "clinic", "diagnostic", "pharmacy"] }, city: { type: "string" } },
    },
    run: async (_ctx, args) => {
      const conds = [eq(organizationsTable.status, "approved")];
      if (args.type) conds.push(eq(organizationsTable.type, str(args.type)));
      if (args.city) conds.push(ilike(organizationsTable.city, `%${str(args.city)}%`));
      const orgs = await db.select().from(organizationsTable).where(and(...conds)).limit(8);
      return JSON.stringify(orgs.map((o) => ({ id: o.id, name: o.name, type: o.type, city: o.city })));
    },
  },
  {
    name: "create_reminder",
    description: "Schedule a reminder, test or appointment for the patient. Requires the patient's approval.",
    audience: "patient",
    requiresApproval: true,
    risk: "low",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        kind: { type: "string", enum: ["appointment", "test", "task", "activity", "medication"] },
        when: { type: "string", description: "ISO datetime or HH:mm" },
        detail: { type: "string" },
      },
      required: ["title", "when"],
    },
    title: (a) => `Add reminder: ${str(a.title)}`,
    run: async (ctx, args) => {
      const kind = ["appointment", "test", "task", "activity", "medication"].includes(str(args.kind)) ? str(args.kind) : "task";
      const due = nextDueAt(str(args.when));
      await db.insert(scheduleItemsTable).values({
        patientId: ctx.patientId,
        kind,
        title: str(args.title, "Reminder"),
        detail: str(args.detail) || null,
        dueAt: due,
        source: "ai",
      });
      return `Reminder "${str(args.title)}" scheduled for ${due.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}.`;
    },
  },
  {
    name: "add_medication",
    description: "Add a medication to the patient's list with daily times. Requires approval.",
    audience: "patient",
    requiresApproval: true,
    risk: "medium",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        dosage: { type: "string" },
        frequency: { type: "string" },
        times: { type: "array", items: { type: "string" } },
        instructions: { type: "string" },
      },
      required: ["name"],
    },
    title: (a) => `Add medicine: ${str(a.name)}${a.dosage ? ` ${str(a.dosage)}` : ""}`,
    run: async (ctx, args) => {
      const times = Array.isArray(args.times) ? args.times.map(String).filter((t) => /^\d{1,2}:\d{2}$/.test(t)) : [];
      const [med] = await db
        .insert(medicationsTable)
        .values({
          patientId: ctx.patientId,
          name: str(args.name, "Medicine"),
          dosage: str(args.dosage) || null,
          frequency: str(args.frequency) || null,
          times,
          instructions: str(args.instructions) || null,
          source: "ai",
          startDate: new Date().toISOString().slice(0, 10),
        })
        .returning();
      await addTimelineEvent({
        patientId: ctx.patientId,
        occurredAt: new Date(),
        kind: "medication",
        title: `Started ${med!.name}`,
        description: [med!.dosage, med!.frequency].filter(Boolean).join(", ") || null,
        severity: "info",
        refType: "medication",
        refId: med!.id,
      });
      return `${med!.name} added to medications.`;
    },
  },
  {
    name: "log_symptom",
    description: "Log a symptom or health note on the patient's Pulse Line. Requires approval.",
    audience: "patient",
    requiresApproval: true,
    risk: "low",
    inputSchema: {
      type: "object",
      properties: { symptom: { type: "string" }, severity: { type: "string", enum: ["info", "attention", "critical"] }, note: { type: "string" } },
      required: ["symptom"],
    },
    title: (a) => `Log on Pulse Line: ${str(a.symptom)}`,
    run: async (ctx, args) => {
      const sev = ["info", "attention", "critical"].includes(str(args.severity)) ? str(args.severity) : "attention";
      await addTimelineEvent({
        patientId: ctx.patientId,
        occurredAt: new Date(),
        kind: "milestone",
        title: str(args.symptom, "Symptom"),
        description: str(args.note) || null,
        severity: sev,
      });
      return `Logged "${str(args.symptom)}" on your Pulse Line.`;
    },
  },
  {
    name: "create_care_request",
    description:
      "Send the patient's concern to a hospital/clinic. The message is AI-triaged before it reaches the organization. Requires approval.",
    audience: "patient",
    requiresApproval: true,
    risk: "medium",
    inputSchema: {
      type: "object",
      properties: { message: { type: "string" }, organizationId: { type: "integer" } },
      required: ["message"],
    },
    title: (a) => `Send to hospital: "${str(a.message).slice(0, 60)}"`,
    run: async (ctx, args) => {
      const { request } = await submitCareRequest(ctx.patientId, str(args.message), args.organizationId ? Number(args.organizationId) : null);
      return `Care request #${request.id} sent (${request.triage?.urgency ?? "routine"}).`;
    },
  },
  {
    name: "find_nearby_hospitals",
    description:
      "Find approved hospitals and clinics near the patient (live GPS if shared, else last known location or home city), nearest first. Returns hospital cards as JSON: id, name, type, distanceKm, openNow, open24x7, hours, phone, address, directionsUrl.",
    audience: "patient",
    requiresApproval: false,
    risk: "low",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["hospital", "clinic"], description: "Optional filter" },
        emergencyOnly: { type: "boolean", description: "Only places that take emergencies (hospitals and 24x7 clinics)" },
        limit: { type: "integer", description: "Max results, default 5" },
      },
    },
    run: async (ctx, args) => {
      const { locatePatient, nearbyOrganizations } = await import("../services/geo");
      const { toHospitalCard } = await import("../services/emergency");
      const from = await locatePatient(ctx.patientId);
      const list = await nearbyOrganizations(from, {
        types: args.type ? [str(args.type)] : undefined,
        emergencyOnly: !!args.emergencyOnly,
        limit: Math.min(Number(args.limit) || 5, 10),
      });
      return JSON.stringify({ kind: "hospital_cards", locationSource: from?.source ?? "none", hospitals: list.map((n) => toHospitalCard(n.org, n.distanceKm)) });
    },
  },
  {
    name: "request_appointment",
    description:
      "Request an appointment at a hospital or clinic for a given time (ISO 8601). The hospital confirms or declines it in their portal. Use find_nearby_hospitals first to get an organizationId. Requires approval.",
    audience: "patient",
    requiresApproval: true,
    risk: "medium",
    inputSchema: {
      type: "object",
      properties: {
        organizationId: { type: "integer" },
        startsAt: { type: "string", description: "ISO date-time of the slot" },
        reason: { type: "string" },
      },
      required: ["organizationId", "startsAt"],
    },
    title: (a) => `Book a visit on ${new Date(str(a.startsAt)).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}`,
    run: async (ctx, args) => {
      const { requestAppointment } = await import("../services/appointments");
      const a = await requestAppointment(ctx.patientId, Number(args.organizationId), str(args.startsAt), args.reason ? str(args.reason) : null, "ai");
      return JSON.stringify({ kind: "appointment", appointment: a });
    },
  },
  {
    name: "raise_emergency",
    description:
      "Raise an SOS: offer the patient's emergency to the nearest hospitals (2 minutes each, first to accept wins) with their history, allergies, medicines and location. Only for possible emergencies. Requires approval.",
    audience: "patient",
    requiresApproval: true,
    risk: "high",
    inputSchema: {
      type: "object",
      properties: { message: { type: "string", description: "What is happening, in the patient's words" } },
      required: ["message"],
    },
    title: () => "Alert nearby hospitals now (SOS)",
    run: async (ctx, args) => {
      const { raiseSos } = await import("../services/emergency");
      const { emergency } = await raiseSos({ patientId: ctx.patientId, text: str(args.message), source: "agent", force: true });
      return JSON.stringify({
        kind: "emergency",
        emergencyId: emergency.id,
        status: emergency.status,
        hospitalsContacted: emergency.contactedCount,
        note: "Live status is on the SOS screen. Call 108 (ambulance) or 112 if it gets worse.",
      });
    },
  },
  {
    name: "get_patient_summary",
    description: "Doctor tool: full clinical context of the patient in this visit.",
    audience: "doctor",
    requiresApproval: false,
    risk: "low",
    inputSchema: { type: "object", properties: {} },
    run: async (ctx) => {
      const { patientContextText } = await import("../services/patient");
      return patientContextText(ctx.patientId);
    },
  },
  {
    name: "search_patient_records",
    description: "Doctor tool: semantic search over the patient's records and past visits.",
    audience: "doctor",
    requiresApproval: false,
    risk: "low",
    inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    run: async (ctx, args) => {
      const { passages } = await retrieve(ctx.patientId, str(args.query), 5);
      return JSON.stringify(passages.map((p) => ({ title: p.title, text: p.text.slice(0, 500) })));
    },
  },
];

export function getTool(name: string): ToolDef | undefined {
  return TOOLS.find((t) => t.name === name);
}

export async function executeTool(name: string, ctx: ToolContext, args: Record<string, unknown>): Promise<string> {
  const tool = getTool(name);
  if (!tool) throw new Error(`Unknown tool ${name}`);
  return tool.run(ctx, args);
}

/** Shared by the API route and the agent tool: triage first, then deliver. */
export async function submitCareRequest(patientId: number, message: string, organizationId: number | null, preTriage?: TriageData | null) {
  const { patientContextText } = await import("../services/patient");
  const { chat } = await import("./groq");
  const settings = await getSettings();
  const trace = new Trace("care_request_triage", "care_request", patientId, message);
  const ctxText = await patientContextText(patientId);
  const result = preTriage ?? (await triage(trace, message, ctxText, settings.triageGuardrails));

  let aiBrief: string | null = null;
  try {
    const out = await trace.step("brief", "Write brief for hospital", () =>
      chat(
        trace,
        [
          {
            role: "system",
            content:
              "Write a 3-4 sentence clinical intake brief for the receiving hospital: who the patient is, the concern, relevant history, triage level. Plain text, no preamble.",
          },
          { role: "user", content: `Patient:\n${ctxText}\n\nConcern: ${message}\nTriage: ${result.urgency} — ${result.rationale}` },
        ],
        { purpose: "care_brief", fast: true, maxTokens: 250 },
      ),
    );
    aiBrief = out.content;
  } catch {
    aiBrief = `Patient concern: "${message}". Triage: ${result.urgency}. ${result.redFlags.length ? `Red flags: ${result.redFlags.join(", ")}.` : ""} (AI brief unavailable — GROQ_API_KEY not set.)`;
  }

  const [request] = await db
    .insert(careRequestsTable)
    .values({
      patientId,
      organizationId,
      message,
      triage: result,
      aiBrief,
      status: result.urgency === "emergency" ? "escalated" : "new",
    })
    .returning();
  await addTimelineEvent({
    patientId,
    occurredAt: new Date(),
    kind: "care_request",
    title: result.urgency === "emergency" ? "Emergency concern escalated" : "Asked a hospital",
    description: message.slice(0, 200),
    severity: result.urgency === "emergency" ? "critical" : result.urgency === "urgent" ? "attention" : "info",
    refType: "care_request",
    refId: request!.id,
    organizationId,
  });
  const runId = await trace.finish({ output: JSON.stringify({ triage: result, aiBrief }), safetyFlag: result.guardrail ?? null });
  return { request: request!, runId, keyMissing: [...trace.keyMissing] };
}

/** Light search helper used by the organizations directory. */
export async function searchOrganizations(type?: string) {
  const conds = [eq(organizationsTable.status, "approved")];
  if (type) conds.push(eq(organizationsTable.type, type));
  return db
    .select()
    .from(organizationsTable)
    .where(and(...conds, or(eq(organizationsTable.status, "approved"))))
    .orderBy(asc(organizationsTable.name));
}
