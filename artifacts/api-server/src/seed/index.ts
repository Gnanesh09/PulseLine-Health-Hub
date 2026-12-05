import { randomBytes } from "node:crypto";
import {
  careRequestsTable,
  db,
  encountersTable,
  familyLinksTable,
  medicationsTable,
  nudgesTable,
  organizationsTable,
  patientProfilesTable,
  recordPagesTable,
  recordsTable,
  scheduleItemsTable,
  timelineEventsTable,
  usersTable,
  type Finding,
} from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { env } from "../config/env";
import { logger } from "../lib/logger";
import { hashPassword } from "../services/auth";
import { generatePulseId } from "../services/patient";
import { textPdf } from "./pdf";

/**
 * Seeds a realistic demo world on an empty database so the product works the
 * moment `docker compose up` finishes. Demo accounts are flagged `isDemo` and
 * are what test mode signs you in as. No AI runs are fabricated — the AI
 * observability console only ever shows real runs.
 */
const DEMO_PASSWORD = "pulseline123";

const at = (iso: string) => new Date(iso);
const daysAgo = (n: number, hour = 10) => {
  const d = new Date(Date.now() - n * 86400_000);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const todayAt = (h: number, m = 0, plusDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + plusDays);
  d.setHours(h, m, 0, 0);
  return d;
};

export async function ensureSuperAdmin() {
  const [admin] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, env.adminEmail));
  if (admin) return;
  // The real password is checked against PULSELINE_ADMIN_PASSWORD; this hash is never used.
  await db.insert(usersTable).values({
    email: env.adminEmail,
    name: "PulseLine Admin",
    passwordHash: await hashPassword(randomBytes(24).toString("hex")),
    role: "super_admin",
    isDemo: true,
    demoDescription: "Platform console: approvals, server-driven UI, AI observability and evals",
  });
}

export async function seedIfEmpty() {
  await ensureSuperAdmin();
  if (!env.seedDemo) return;
  const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(usersTable).where(eq(usersTable.role, "patient"));
  if ((c?.n ?? 0) > 0) return;
  logger.info("Seeding demo data");
  const pw = await hashPassword(DEMO_PASSWORD);

  // ---- organizations ----
  const [sunrise] = await db
    .insert(organizationsTable)
    .values({
      name: "Sunrise Multispeciality Hospital",
      type: "hospital",
      status: "approved",
      registrationNumber: "MH-PUN-HSP-20417",
      email: "admin@sunrisehospital.in",
      phone: "+91 20 4012 7788",
      address: "Survey No. 12, Baner Road",
      city: "Pune",
      state: "Maharashtra",
      adminName: "Anil Deshpande",
      reviewedAt: daysAgo(400),
      createdAt: daysAgo(402),
    })
    .returning();
  await db.insert(organizationsTable).values({
    name: "CarePlus Diagnostics",
    type: "diagnostic",
    status: "pending",
    registrationNumber: "MH-PUN-LAB-88213",
    email: "hello@careplusdx.in",
    phone: "+91 98220 11223",
    address: "FC Road, Shivajinagar",
    city: "Pune",
    state: "Maharashtra",
    adminName: "Kavita Rao",
  });
  const [careplus] = await db.select().from(organizationsTable).where(eq(organizationsTable.name, "CarePlus Diagnostics"));

  // ---- patients (Ramesh first: he is the default test-mode patient) ----
  const [ramesh] = await db
    .insert(usersTable)
    .values({
      email: "ramesh@pulseline.demo",
      name: "Ramesh Kumar",
      phone: "+91 98765 43210",
      passwordHash: pw,
      role: "patient",
      pulseId: await generatePulseId(),
      isDemo: true,
      demoDescription: "61, type 2 diabetes + hypertension. Full Pulse Line, records and medicines",
      createdAt: at("2024-02-10T10:00:00+05:30"),
    })
    .returning();
  const [priya] = await db
    .insert(usersTable)
    .values({
      email: "priya@pulseline.demo",
      name: "Priya Kumar",
      phone: "+91 99200 55678",
      passwordHash: pw,
      role: "patient",
      pulseId: await generatePulseId(),
      isDemo: true,
      demoDescription: "Ramesh's daughter and caregiver; manages her father's health",
      createdAt: at("2024-02-10T10:30:00+05:30"),
    })
    .returning();

  // ---- org people ----
  await db.insert(usersTable).values([
    {
      email: "admin@sunrisehospital.in",
      name: "Anil Deshpande",
      phone: "+91 20 4012 7788",
      passwordHash: pw,
      role: "org_admin",
      organizationId: sunrise!.id,
      staffTitle: "admin",
      isDemo: true,
      demoDescription: "Hospital admin at Sunrise: staff, visits, care requests",
    },
    {
      email: "meera.iyer@sunrisehospital.in",
      name: "Dr. Meera Iyer",
      phone: "+91 98230 44556",
      passwordHash: pw,
      role: "org_staff",
      organizationId: sunrise!.id,
      staffTitle: "doctor",
      specialty: "Internal Medicine & Diabetology",
      isDemo: true,
      demoDescription: "Doctor at Sunrise: scan a patient QR, get the AI brief, ask by voice",
    },
    {
      email: "hello@careplusdx.in",
      name: "Kavita Rao",
      phone: "+91 98220 11223",
      passwordHash: pw,
      role: "org_admin",
      organizationId: careplus!.id,
      staffTitle: "admin",
      isDemo: true,
      demoDescription: "Diagnostic lab admin, registration awaiting PulseLine approval",
    },
  ]);
  const [meera] = await db.select().from(usersTable).where(eq(usersTable.email, "meera.iyer@sunrisehospital.in"));

  await db.insert(patientProfilesTable).values([
    {
      userId: ramesh!.id,
      dateOfBirth: "1965-03-14",
      gender: "male",
      bloodGroup: "B+",
      heightCm: 168,
      weightKg: 78,
      city: "Pune",
      state: "Maharashtra",
      pincode: "411045",
      language: "Hindi",
      conditions: ["Type 2 Diabetes", "Hypertension"],
      allergies: ["Sulfa drugs"],
      hasAllergies: true,
      emergencyContactName: "Priya Kumar (daughter)",
      emergencyContactPhone: "+91 99200 55678",
      preferredOrganizationId: sunrise!.id,
      onboardingStep: 7,
      onboardingComplete: true,
    },
    {
      userId: priya!.id,
      dateOfBirth: "1993-08-22",
      gender: "female",
      bloodGroup: "O+",
      city: "Pune",
      state: "Maharashtra",
      language: "English",
      conditions: [],
      allergies: [],
      hasAllergies: false,
      emergencyContactName: "Ramesh Kumar",
      emergencyContactPhone: "+91 98765 43210",
      preferredOrganizationId: sunrise!.id,
      onboardingStep: 7,
      onboardingComplete: true,
    },
  ]);
  await db.insert(familyLinksTable).values([
    { ownerUserId: priya!.id, memberUserId: ramesh!.id, relation: "Father", permission: "manage", isCaregiver: true },
    { ownerUserId: ramesh!.id, memberUserId: priya!.id, relation: "Daughter", permission: "view", isCaregiver: false },
  ]);

  // ---- medications ----
  const meds = await db
    .insert(medicationsTable)
    .values([
      { patientId: ramesh!.id, name: "Metformin", dosage: "500 mg", frequency: "Twice daily after meals", times: ["08:30", "20:30"], instructions: "After breakfast and dinner", prescribedBy: "Dr. Meera Iyer", startDate: "2024-03-02", source: "doctor" },
      { patientId: ramesh!.id, name: "Telmisartan", dosage: "40 mg", frequency: "Once daily", times: ["09:00"], instructions: "Morning, with water", prescribedBy: "Dr. Meera Iyer", startDate: "2024-03-02", source: "doctor" },
      { patientId: ramesh!.id, name: "Atorvastatin", dosage: "10 mg", frequency: "Once daily at night", times: ["21:30"], instructions: "At bedtime", prescribedBy: "Dr. Meera Iyer", startDate: "2025-09-20", source: "doctor" },
    ])
    .returning();

  // ---- records (real PDFs with a text layer) ----
  const recordSeeds: {
    title: string;
    type: string;
    date: string;
    issuer: string;
    lines: string[];
    summary: string;
    findings: Finding[];
    meds: string[];
    tags: string[];
  }[] = [
    {
      title: "HbA1c & Lipid Profile",
      type: "lab_report",
      date: "2026-09-12",
      issuer: "Sunrise Diagnostics, Pune",
      lines: [
        "SUNRISE DIAGNOSTICS - Baner Road, Pune",
        "Patient: Ramesh Kumar   Age/Sex: 61/M   Date: 12-09-2026",
        "Ref. by: Dr. Meera Iyer",
        "",
        "HbA1c (Glycated Haemoglobin)      8.1 %      Ref: 4.0 - 5.6",
        "Fasting Blood Sugar               152 mg/dL  Ref: 70 - 100",
        "Total Cholesterol                 212 mg/dL  Ref: < 200",
        "LDL Cholesterol                   138 mg/dL  Ref: < 100",
        "HDL Cholesterol                   41 mg/dL   Ref: > 40",
        "Triglycerides                     178 mg/dL  Ref: < 150",
        "Serum Creatinine                  1.0 mg/dL  Ref: 0.7 - 1.3",
        "",
        "Impression: Suboptimal glycaemic control. Dyslipidaemia.",
      ],
      summary:
        "Your average sugar (HbA1c 8.1%) is above the target of 7% and LDL cholesterol is high. Kidney function (creatinine) is normal. Worth discussing with your doctor at the next visit.",
      findings: [
        { label: "HbA1c", value: "8.1", unit: "%", flag: "high", referenceRange: "4.0-5.6" },
        { label: "Fasting Blood Sugar", value: "152", unit: "mg/dL", flag: "high", referenceRange: "70-100" },
        { label: "LDL Cholesterol", value: "138", unit: "mg/dL", flag: "high", referenceRange: "<100" },
        { label: "Triglycerides", value: "178", unit: "mg/dL", flag: "high", referenceRange: "<150" },
        { label: "Serum Creatinine", value: "1.0", unit: "mg/dL", flag: "normal", referenceRange: "0.7-1.3" },
      ],
      meds: [],
      tags: ["diabetes", "cholesterol", "blood test"],
    },
    {
      title: "Prescription - Dr. Meera Iyer",
      type: "prescription",
      date: "2025-09-20",
      issuer: "Sunrise Multispeciality Hospital",
      lines: [
        "SUNRISE MULTISPECIALITY HOSPITAL",
        "Dr. Meera Iyer, MD (Internal Medicine) - Reg. MMC 2009/04/1187",
        "Patient: Ramesh Kumar  61/M   Date: 20-09-2025",
        "",
        "Dx: Type 2 Diabetes Mellitus, Essential Hypertension, Dyslipidaemia",
        "",
        "1. Tab Metformin 500 mg      1-0-1  after meals   x 90 days",
        "2. Tab Telmisartan 40 mg     1-0-0               x 90 days",
        "3. Tab Atorvastatin 10 mg    0-0-1  at bedtime   x 90 days",
        "",
        "Advice: 30 min brisk walk daily. Avoid sweets and fried food.",
        "Review after 3 months with HbA1c and lipid profile.",
      ],
      summary:
        "Dr. Meera Iyer continued Metformin and Telmisartan and started Atorvastatin for cholesterol. Review in 3 months with HbA1c and lipid tests.",
      findings: [],
      meds: ["Metformin 500 mg 1-0-1", "Telmisartan 40 mg 1-0-0", "Atorvastatin 10 mg 0-0-1"],
      tags: ["prescription", "diabetes", "blood pressure"],
    },
    {
      title: "ECG Report",
      type: "imaging",
      date: "2025-03-05",
      issuer: "Sunrise Multispeciality Hospital",
      lines: [
        "SUNRISE MULTISPECIALITY HOSPITAL - Cardiology",
        "Patient: Ramesh Kumar  60/M   Date: 05-03-2025",
        "",
        "12-lead ECG at rest",
        "Rate: 78 bpm, Sinus rhythm",
        "PR 160 ms, QRS 90 ms, QTc 410 ms",
        "No ST-T changes. No evidence of ischaemia.",
        "",
        "Impression: Normal ECG.",
      ],
      summary: "Your heart tracing (ECG) was normal: regular rhythm at 78 beats per minute with no signs of strain or blockage.",
      findings: [
        { label: "Heart rate", value: "78", unit: "bpm", flag: "normal", referenceRange: "60-100" },
        { label: "QTc", value: "410", unit: "ms", flag: "normal", referenceRange: "<450" },
      ],
      meds: [],
      tags: ["heart", "ecg"],
    },
  ];

  const recordIds: number[] = [];
  for (const r of recordSeeds) {
    const data = textPdf(r.lines);
    const [rec] = await db
      .insert(recordsTable)
      .values({
        patientId: ramesh!.id,
        title: r.title,
        recordType: r.type,
        status: "ready",
        fileName: `${r.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`,
        mimeType: "application/pdf",
        sizeBytes: data.length,
        recordDate: r.date,
        issuer: r.issuer,
        extractedText: r.lines.join("\n"),
        aiSummary: r.summary,
        findings: r.findings,
        medicationsDetected: r.meds,
        tags: r.tags,
        createdAt: at(`${r.date}T18:00:00+05:30`),
      })
      .returning();
    await db.insert(recordPagesTable).values({ recordId: rec!.id, position: 0, fileName: rec!.fileName, mimeType: "application/pdf", sizeBytes: data.length, storage: "db", data });
    recordIds.push(rec!.id);
  }

  // ---- past visit ----
  const [visit] = await db
    .insert(encountersTable)
    .values({
      organizationId: sunrise!.id,
      doctorId: meera!.id,
      patientId: ramesh!.id,
      status: "closed",
      reason: "Quarterly diabetes review",
      notes: "Walks 20 min/day. Occasional missed evening dose. BP 138/86.",
      diagnosis: "Type 2 Diabetes - suboptimal control; Hypertension; Dyslipidaemia",
      prescriptions: ["Metformin 500 mg 1-0-1", "Telmisartan 40 mg 1-0-0", "Atorvastatin 10 mg 0-0-1"],
      followUp: "Review in 3 months with HbA1c and lipid profile",
      summaryStatus: "succeeded",
      closingSummary:
        "Dr. Meera Iyer reviewed your diabetes and blood pressure. She added Atorvastatin for cholesterol and asked you to walk 30 minutes daily. Come back in 3 months with HbA1c and lipid tests.",
      openedAt: at("2025-09-20T11:00:00+05:30"),
      closedAt: at("2025-09-20T11:25:00+05:30"),
    })
    .returning();

  // ---- Pulse Line ----
  await db.insert(timelineEventsTable).values([
    { patientId: ramesh!.id, occurredAt: at("2024-02-10T10:00:00+05:30"), kind: "signup", title: "Joined PulseLine", description: "Priya set up the family account.", severity: "info" },
    { patientId: ramesh!.id, occurredAt: at("2024-03-02T11:00:00+05:30"), kind: "diagnosis", title: "Type 2 Diabetes and Hypertension", description: "Diagnosed at Sunrise Multispeciality Hospital. Started Metformin and Telmisartan.", severity: "attention", organizationId: sunrise!.id },
    { patientId: ramesh!.id, occurredAt: at("2024-03-02T11:30:00+05:30"), kind: "medication", title: "Started Metformin and Telmisartan", description: "Metformin 500 mg twice daily, Telmisartan 40 mg once daily.", severity: "info", refType: "medication", refId: meds[0]!.id },
    { patientId: ramesh!.id, occurredAt: at("2024-11-18T09:00:00+05:30"), kind: "milestone", title: "Lost 4 kg", description: "Weight down from 82 kg to 78 kg with daily walks.", severity: "info" },
    { patientId: ramesh!.id, occurredAt: at("2025-03-05T10:00:00+05:30"), kind: "record", title: "ECG Report", description: recordSeeds[2]!.summary, severity: "info", refType: "record", refId: recordIds[2] },
    { patientId: ramesh!.id, occurredAt: at("2025-07-14T22:10:00+05:30"), kind: "care_request", title: "Dizziness after dinner", description: "Asked Sunrise about feeling dizzy; advised to check sugar and BP. Resolved.", severity: "attention", organizationId: sunrise!.id },
    { patientId: ramesh!.id, occurredAt: at("2025-09-20T11:25:00+05:30"), kind: "diagnosis", title: "Dyslipidaemia - Sunrise Multispeciality Hospital", description: visit!.closingSummary, severity: "attention", refType: "encounter", refId: visit!.id, organizationId: sunrise!.id },
    { patientId: ramesh!.id, occurredAt: at("2025-09-20T18:00:00+05:30"), kind: "record", title: "Prescription - Dr. Meera Iyer", description: recordSeeds[1]!.summary, severity: "info", refType: "record", refId: recordIds[1] },
    { patientId: ramesh!.id, occurredAt: at("2025-09-20T19:00:00+05:30"), kind: "medication", title: "Started Atorvastatin", description: "10 mg at bedtime.", severity: "info", refType: "medication", refId: meds[2]!.id },
    { patientId: ramesh!.id, occurredAt: at("2026-09-12T18:00:00+05:30"), kind: "lab", title: "HbA1c & Lipid Profile", description: recordSeeds[0]!.summary, severity: "attention", refType: "record", refId: recordIds[0] },
    { patientId: priya!.id, occurredAt: at("2024-02-10T10:30:00+05:30"), kind: "signup", title: "Joined PulseLine", severity: "info" },
    { patientId: priya!.id, occurredAt: at("2024-02-10T10:40:00+05:30"), kind: "family", title: "Added Ramesh Kumar (Father)", description: "Caregiver access.", severity: "info" },
  ]);

  await db.insert(careRequestsTable).values({
    patientId: ramesh!.id,
    organizationId: sunrise!.id,
    message: "Feeling dizzy after dinner for two days, sugar was 210 at night.",
    status: "resolved",
    triage: {
      urgency: "urgent",
      rationale: "Dizziness with high post-meal sugar in a diabetic on antihypertensives needs review within 24 hours.",
      redFlags: ["Dizziness", "Post-meal glucose 210 mg/dL"],
      recommendedAction: "See your doctor within 24 hours; check BP and sugar before.",
      specialty: "Internal Medicine",
      confidence: 0.8,
      guardrail: null,
    },
    aiBrief:
      "61-year-old male with type 2 diabetes and hypertension on Metformin and Telmisartan reports 2 days of post-dinner dizziness with night glucose 210 mg/dL. Allergic to sulfa drugs. Triage: urgent.",
    createdAt: at("2025-07-14T22:10:00+05:30"),
  });

  // ---- schedule & nudges ----
  await db.insert(scheduleItemsTable).values([
    { patientId: ramesh!.id, kind: "activity", title: "Evening walk, 30 min", detail: "Advised by Dr. Meera Iyer", dueAt: todayAt(18, 30), source: "doctor" },
    { patientId: ramesh!.id, kind: "test", title: "HbA1c & lipid profile (3-month review)", detail: "Fasting 10-12 hours", dueAt: todayAt(8, 0, 2), source: "doctor" },
    { patientId: ramesh!.id, kind: "appointment", title: "Review with Dr. Meera Iyer", detail: "Sunrise Multispeciality Hospital, OPD 2", dueAt: todayAt(11, 0, 5), source: "doctor" },
  ]);
  await db.insert(nudgesTable).values([
    {
      patientId: ramesh!.id,
      kind: "question",
      title: "Did you check your sugar this morning?",
      body: "Your last HbA1c was 8.1%. A daily fasting reading helps Dr. Meera adjust your medicines.",
      priority: "high",
      options: [
        { id: "yes", label: "Yes, logged it" },
        { id: "later", label: "Remind me later" },
      ],
      sourceAgent: "care_agent",
      dedupeKey: "daily-sugar-check",
      payload: { action: "log_answer" },
    },
    {
      patientId: ramesh!.id,
      kind: "reminder",
      title: "3-month review is due",
      body: "Book your HbA1c and lipid tests before seeing Dr. Meera Iyer.",
      priority: "normal",
      options: [{ id: "ok", label: "Okay" }],
      sourceAgent: "care_agent",
      dedupeKey: "review-due",
    },
    {
      patientId: priya!.id,
      kind: "insight",
      title: "Papa's sugar is above target",
      body: "Ramesh's latest HbA1c was 8.1%. You may want to check in on his evening Metformin.",
      priority: "high",
      options: [{ id: "ok", label: "Got it" }],
      sourceAgent: "care_agent",
      dedupeKey: "caregiver-hba1c",
    },
  ]);

  logger.info({ password: DEMO_PASSWORD }, "Demo data seeded (demo accounts share this password)");
}

/**
 * Idempotent: gives demo hospitals coordinates and hours, and adds a small
 * network of fictional approved hospitals around Pune so an SOS has several
 * places to go. Each gets an "emergency desk" demo login. Runs on every boot
 * so existing databases pick it up without a reset.
 */
const PUNE_NETWORK = [
  { name: "Deccan Heart & Emergency Hospital", type: "hospital", lat: 18.5167, lng: 73.8415, address: "Jangli Maharaj Road, Deccan Gymkhana", phone: "+91 20 4100 2200", reg: "MH-PUN-HSP-31102", slug: "deccanheart", admin: "Dr. Meera Kulkarni" },
  { name: "Kothrud Lifeline Hospital", type: "hospital", lat: 18.5074, lng: 73.8077, address: "Paud Road, Kothrud", phone: "+91 20 4100 3300", reg: "MH-PUN-HSP-31877", slug: "kothrudlifeline", admin: "Sanjay Patil" },
  { name: "Aundh City Hospital", type: "hospital", lat: 18.559, lng: 73.8078, address: "ITI Road, Aundh", phone: "+91 20 4100 4400", reg: "MH-PUN-HSP-32014", slug: "aundhcity", admin: "Farah Shaikh" },
  { name: "Hinjewadi Emergency Care", type: "hospital", lat: 18.5913, lng: 73.7389, address: "Phase 1, Hinjewadi", phone: "+91 20 4100 5500", reg: "MH-PUN-HSP-32456", slug: "hinjewadiec", admin: "Rohit Joshi" },
  { name: "Viman Nagar Medical Centre", type: "hospital", lat: 18.5679, lng: 73.9143, address: "Datta Mandir Chowk, Viman Nagar", phone: "+91 20 4100 6600", reg: "MH-PUN-HSP-33090", slug: "vimannagarmc", admin: "Neha Agarwal" },
  { name: "Wakad Family Clinic", type: "clinic", lat: 18.5987, lng: 73.765, address: "Dange Chowk Road, Wakad", phone: "+91 20 4100 7700", reg: "MH-PUN-CLN-14021", slug: "wakadclinic", admin: "Dr. Arjun Menon", opensAt: "09:00", closesAt: "21:00" },
] as const;

export async function ensureHospitalNetwork() {
  if (!env.seedDemo) return;
  await db
    .update(organizationsTable)
    .set({ latitude: 18.559, longitude: 73.7868, open24x7: true })
    .where(sql`${organizationsTable.name} = 'Sunrise Multispeciality Hospital' and ${organizationsTable.latitude} is null`);
  await db
    .update(organizationsTable)
    .set({ latitude: 18.5308, longitude: 73.8474, opensAt: "07:00", closesAt: "21:00" })
    .where(sql`${organizationsTable.name} = 'CarePlus Diagnostics' and ${organizationsTable.latitude} is null`);
  const [ramesh] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, "ramesh@pulseline.demo"));
  if (ramesh) {
    await db
      .update(patientProfilesTable)
      .set({ lastLatitude: 18.5642, lastLongitude: 73.7769, locationUpdatedAt: new Date(Date.now() - 86_400_000) })
      .where(sql`${patientProfilesTable.userId} = ${ramesh.id} and ${patientProfilesTable.lastLatitude} is null`);
    // His home on the map (Baner, Pune), as if picked during onboarding.
    await db
      .update(patientProfilesTable)
      .set({ homeLatitude: 18.5642, homeLongitude: 73.7769, homeAccuracyM: 20, homeAddress: "Baner Road, Baner" })
      .where(sql`${patientProfilesTable.userId} = ${ramesh.id} and ${patientProfilesTable.homeLatitude} is null`);
  }

  let pw: string | null = null;
  for (const h of PUNE_NETWORK) {
    const email = `desk@${h.slug}.demo`;
    const [existing] = await db.select({ id: organizationsTable.id }).from(organizationsTable).where(eq(organizationsTable.registrationNumber, h.reg));
    if (existing) continue;
    pw ??= await hashPassword(DEMO_PASSWORD);
    const isClinic = h.type === "clinic";
    const [org] = await db
      .insert(organizationsTable)
      .values({
        name: h.name,
        type: h.type,
        status: "approved",
        registrationNumber: h.reg,
        email: `admin@${h.slug}.demo`,
        phone: h.phone,
        address: h.address,
        city: "Pune",
        state: "Maharashtra",
        adminName: h.admin,
        latitude: h.lat,
        longitude: h.lng,
        open24x7: !isClinic,
        opensAt: isClinic ? (h as { opensAt: string }).opensAt : null,
        closesAt: isClinic ? (h as { closesAt: string }).closesAt : null,
        reviewedAt: daysAgo(120),
        createdAt: daysAgo(122),
      })
      .returning();
    await db
      .insert(usersTable)
      .values({
        email,
        name: `${h.name.split(" ")[0]} Emergency Desk`,
        phone: h.phone,
        passwordHash: pw,
        role: "org_admin",
        organizationId: org!.id,
        staffTitle: "Emergency desk",
        isDemo: true,
        demoDescription: `${h.name}: receives SOS alerts (fictional hospital for the demo)`,
      })
      .onConflictDoNothing();
  }
  if (pw) logger.info("Seeded Pune hospital network");
}
