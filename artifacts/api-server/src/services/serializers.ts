import type {
  CareRequestRow,
  EncounterRow,
  MedicationRow,
  NudgeRow,
  OrganizationRow,
  PatientProfileRow,
  RecordRow,
  ScheduleItemRow,
  TimelineEventRow,
  UserRow,
  AgentActionRow,
  AgentTaskRow,
} from "@workspace/db";
import { ageFromDob, iso } from "../lib/http";

/** Row → API shape mappers. Kept in one place so every route returns identical shapes. */

export function toUser(u: UserRow, extra: { organizationName?: string | null; onboardingComplete?: boolean } = {}) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    phone: u.phone,
    role: u.role as "patient" | "org_admin" | "org_staff" | "super_admin",
    organizationId: u.organizationId,
    organizationName: extra.organizationName ?? null,
    staffTitle: u.staffTitle,
    active: u.active,
    onboardingComplete: extra.onboardingComplete ?? u.role !== "patient",
    pulseId: u.pulseId,
    createdAt: iso(u.createdAt)!,
  };
}

export function toProfile(u: UserRow, p: PatientProfileRow | undefined | null) {
  return {
    userId: u.id,
    pulseId: u.pulseId ?? "",
    name: u.name,
    email: u.email,
    phone: u.phone,
    dateOfBirth: p?.dateOfBirth ?? null,
    age: ageFromDob(p?.dateOfBirth),
    gender: p?.gender ?? null,
    bloodGroup: p?.bloodGroup ?? null,
    heightCm: p?.heightCm ?? null,
    weightKg: p?.weightKg ?? null,
    city: p?.city ?? null,
    state: p?.state ?? null,
    pincode: p?.pincode ?? null,
    homeLocation:
      p?.homeLatitude != null && p.homeLongitude != null
        ? { latitude: p.homeLatitude, longitude: p.homeLongitude, accuracyM: p.homeAccuracyM, address: p.homeAddress }
        : null,
    language: p?.language ?? null,
    conditions: p?.conditions ?? [],
    allergies: p?.allergies ?? [],
    hasAllergies: p?.hasAllergies ?? null,
    emergencyContactName: p?.emergencyContactName ?? null,
    emergencyContactPhone: p?.emergencyContactPhone ?? null,
    preferredOrganizationId: p?.preferredOrganizationId ?? null,
    onboardingStep: p?.onboardingStep ?? 0,
    onboardingComplete: p?.onboardingComplete ?? false,
  };
}

export function toOrganization(o: OrganizationRow, staffCount = 0) {
  return {
    id: o.id,
    name: o.name,
    type: o.type as "hospital" | "clinic" | "diagnostic" | "pharmacy",
    status: o.status as "pending" | "approved" | "rejected",
    registrationNumber: o.registrationNumber,
    email: o.email,
    phone: o.phone,
    address: o.address,
    city: o.city,
    state: o.state,
    pincode: o.pincode,
    latitude: o.latitude,
    longitude: o.longitude,
    locationAccuracyM: o.locationAccuracyM,
    adminName: o.adminName,
    reviewNote: o.reviewNote,
    staffCount,
    createdAt: iso(o.createdAt)!,
    reviewedAt: iso(o.reviewedAt),
  };
}

type SerializablePage = { id: number; position: number; fileName: string; mimeType: string; sizeBytes: number };

export function toRecord(r: RecordRow, opts: { includeText?: boolean; pages?: SerializablePage[] } = {}) {
  const fileUrl = `/api/patient/records/${r.id}/file`;
  return {
    id: r.id,
    title: r.title,
    recordType: r.recordType as "prescription" | "lab_report" | "imaging" | "discharge_summary" | "insurance" | "other",
    status: r.status as "queued" | "processing" | "ready" | "failed",
    fileName: r.fileName,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    fileUrl,
    recordDate: r.recordDate,
    issuer: r.issuer,
    extractedText: opts.includeText ? r.extractedText : null,
    aiSummary: r.aiSummary,
    findings: r.findings ?? [],
    medicationsDetected: r.medicationsDetected ?? [],
    tags: r.tags ?? [],
    error: r.error,
    taskId: r.taskId,
    pageCount: r.pageCount,
    pages: opts.pages?.map((p) => ({
      id: p.id,
      position: p.position,
      fileName: p.fileName,
      mimeType: p.mimeType,
      sizeBytes: p.sizeBytes,
      url: p.id ? `${fileUrl}?page=${p.id}` : fileUrl,
      thumbUrl: p.mimeType.startsWith("image/") ? (p.id ? `${fileUrl}?page=${p.id}&thumb=1` : `${fileUrl}?thumb=1`) : null,
    })),
    createdAt: iso(r.createdAt)!,
  };
}

export function toMedication(m: MedicationRow) {
  return {
    id: m.id,
    name: m.name,
    dosage: m.dosage,
    frequency: m.frequency,
    times: m.times ?? [],
    instructions: m.instructions,
    prescribedBy: m.prescribedBy,
    startDate: m.startDate,
    endDate: m.endDate,
    active: m.active,
    source: m.source,
  };
}

export function toSchedule(s: ScheduleItemRow) {
  return {
    id: s.id,
    kind: s.kind as "medication" | "appointment" | "test" | "task" | "activity",
    title: s.title,
    detail: s.detail,
    dueAt: iso(s.dueAt)!,
    status: s.status as "pending" | "done" | "skipped",
    source: s.source,
    medicationId: s.medicationId,
  };
}

export function toTimelineEvent(e: TimelineEventRow, organizationName: string | null = null) {
  return {
    id: e.id,
    occurredAt: iso(e.occurredAt)!,
    kind: e.kind,
    title: e.title,
    description: e.description,
    severity: e.severity,
    refType: e.refType,
    refId: e.refId,
    organizationName,
  };
}

export function toNudge(n: NudgeRow) {
  return {
    id: n.id,
    kind: n.kind,
    title: n.title,
    body: n.body,
    priority: n.priority as "low" | "normal" | "high" | "critical",
    status: n.status as "open" | "accepted" | "dismissed" | "snoozed" | "answered",
    options: n.options ?? [],
    resurfaceAt: iso(n.resurfaceAt),
    answer: n.answer,
    sourceAgent: n.sourceAgent,
    createdAt: iso(n.createdAt)!,
  };
}

export function toEncounter(
  e: EncounterRow,
  names: { organizationName?: string | null; doctorName?: string | null; patientName: string; patientPulseId: string },
) {
  return {
    id: e.id,
    status: e.status as "open" | "closed",
    organizationId: e.organizationId,
    organizationName: names.organizationName ?? "",
    doctorId: e.doctorId,
    doctorName: names.doctorName ?? null,
    patientId: e.patientId,
    patientName: names.patientName,
    patientPulseId: names.patientPulseId,
    reason: e.reason,
    notes: e.notes,
    diagnosis: e.diagnosis,
    prescriptions: e.prescriptions ?? [],
    followUp: e.followUp,
    summaryStatus: e.summaryStatus as "queued" | "running" | "succeeded" | "failed",
    closingSummary: e.closingSummary,
    openedAt: iso(e.openedAt)!,
    closedAt: iso(e.closedAt),
  };
}

export function toCareRequest(
  c: CareRequestRow,
  names: { patientName: string; patientPulseId: string; organizationName: string | null },
) {
  return {
    id: c.id,
    patientId: c.patientId,
    patientName: names.patientName,
    patientPulseId: names.patientPulseId,
    organizationId: c.organizationId,
    organizationName: names.organizationName,
    message: c.message,
    status: c.status as "new" | "acknowledged" | "scheduled" | "resolved" | "escalated",
    triage: c.triage ?? null,
    aiBrief: c.aiBrief,
    createdAt: iso(c.createdAt)!,
  };
}

export function toAction(a: AgentActionRow) {
  return {
    id: a.id,
    tool: a.tool,
    title: a.title,
    summary: a.summary,
    args: a.args ?? {},
    risk: a.risk,
    status: a.status as "pending" | "approved" | "rejected" | "executed" | "failed",
    result: a.result,
    conversationId: a.conversationId,
    createdAt: iso(a.createdAt)!,
    decidedAt: iso(a.decidedAt),
  };
}

export function toTask(t: AgentTaskRow) {
  return {
    id: t.id,
    type: t.type,
    status: t.status as "queued" | "running" | "succeeded" | "failed",
    attempts: t.attempts,
    error: t.error,
    refType: t.refType,
    refId: t.refId,
    runId: t.runId,
    createdAt: iso(t.createdAt)!,
    startedAt: iso(t.startedAt),
    finishedAt: iso(t.finishedAt),
  };
}
