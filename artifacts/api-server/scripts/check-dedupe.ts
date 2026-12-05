// Regression check for approval dedupe and superseded emergency alerts. Runs against DATABASE_URL
// with a throwaway patient that is deleted at the end.
import { agentActionsTable, db, nudgesTable, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { createPendingAction } from "../src/services/agentActions";
import { retireEmergencyNudges } from "../src/services/emergency";
import { resurfaceNudges } from "../src/services/patient";

let failed = 0;
const check = (name: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${extra}`);
  if (!ok) failed++;
};

const stamp = Date.now();
const [u] = await db
  .insert(usersTable)
  .values({ name: "Dedupe Check", email: `dedupe-${stamp}@check.local`, role: "patient", pulseId: `PL-CHK-${String(stamp).slice(-6)}`, passwordHash: "x" })
  .returning();
const userId = u!.id;
try {
  const base = { userId, tool: "request_appointment", title: "Book a visit on 9 Dec, 10:30", risk: "medium" as const, summary: "check" };
  const a = await createPendingAction({ ...base, args: { organizationId: 1, startsAt: "2026-12-09T10:30:00+05:30" } });
  const same = await createPendingAction({ ...base, args: { startsAt: "2026-12-09T10:30:00+05:30", organizationId: 1 } });
  check("identical request reuses the pending action", same.id === a.id);
  const otherHospital = await createPendingAction({ ...base, args: { organizationId: 3, startsAt: "2026-12-09T10:30:00+05:30" } });
  check("same title, different hospital is a new action", otherHospital.id !== a.id, JSON.stringify(otherHospital.args));

  const rem = { userId, tool: "add_reminder", title: "Remind: take Metformin", risk: "low" as const, summary: "check" };
  const r1 = await createPendingAction({ ...rem, args: { title: "take Metformin", time: "08:00" } });
  const r2 = await createPendingAction({ ...rem, args: { title: "take Metformin", time: "20:00" } });
  check("same title, different reminder time is a new action", r1.id !== r2.id);

  const med = { userId, tool: "add_medication", title: "Add Metformin", risk: "low" as const, summary: "check" };
  const m1 = await createPendingAction({ ...med, args: { name: "Metformin", times: ["08:00"] } });
  const m2 = await createPendingAction({ ...med, args: { name: "Metformin", times: ["08:00", "20:00"] } });
  check("same title, different medicine schedule is a new action", m1.id !== m2.id);

  // Old SOS alert dismissed by the patient, scheduled to come back in the past -> new SOS starts.
  const [old] = await db
    .insert(nudgesTable)
    .values({ patientId: userId, kind: "alert", title: "No hospital could accept. Call 108 now", body: "x", priority: "critical", sourceAgent: "emergency", status: "dismissed", resurfaceAt: new Date(Date.now() - 60_000) })
    .returning();
  const [snoozed] = await db
    .insert(nudgesTable)
    .values({ patientId: userId, kind: "alert", title: "Old accepted", body: "x", priority: "critical", sourceAgent: "emergency", status: "snoozed", resurfaceAt: new Date(Date.now() + 3600_000) })
    .returning();
  const [unrelated] = await db
    .insert(nudgesTable)
    .values({ patientId: userId, kind: "question", title: "Did you take your pills?", body: "x", status: "dismissed", resurfaceAt: new Date(Date.now() - 60_000) })
    .returning();
  await retireEmergencyNudges(userId);
  await resurfaceNudges(userId);
  const [o] = await db.select().from(nudgesTable).where(eq(nudgesTable.id, old!.id));
  const [s] = await db.select().from(nudgesTable).where(eq(nudgesTable.id, snoozed!.id));
  const [n] = await db.select().from(nudgesTable).where(eq(nudgesTable.id, unrelated!.id));
  check("superseded dismissed SOS alert does not resurface", o!.status === "dismissed" && o!.resurfaceAt === null, o!.status);
  check("superseded snoozed SOS alert loses its timer", s!.status === "dismissed" && s!.resurfaceAt === null, s!.status);
  check("non-emergency nudges still resurface", n!.status === "open", n!.status);
} finally {
  await db.delete(agentActionsTable).where(eq(agentActionsTable.userId, userId));
  await db.delete(usersTable).where(eq(usersTable.id, userId));
}
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
