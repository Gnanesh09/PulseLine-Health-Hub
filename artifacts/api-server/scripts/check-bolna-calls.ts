/**
 * Regression check for Bolna call placement, with a mocked Bolna API (no real calls, no keys used).
 * Covers: a timed-out placement never rings again from another account; canceling during
 * placement stops the accepted call; live calls keep refreshing behind many future schedules.
 * Uses the dev database for patient 2 and deletes the rows it creates.
 * Run: pnpm --filter @workspace/api-server run check:calls
 */
import { db, phoneCallsTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { cancelCall, placeCall, sweepCalls } from "../src/services/bolna/calls";

const PATIENT = 2;
const log: string[] = [];
let mode: "timeout" | "slow" | "sweep" = "timeout";
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  const u = String(url);
  if (!u.startsWith("https://api.bolna.ai")) return realFetch(url, init);
  const path = u.replace("https://api.bolna.ai", "");
  log.push(`${init?.method ?? "GET"} ${path}`);
  if (mode === "timeout" && path === "/call") throw new Error("The operation was aborted due to timeout");
  if (mode === "slow" && path === "/call") {
    await new Promise((r) => setTimeout(r, 1500));
    return new Response(JSON.stringify({ execution_id: "exec-slow-1", status: "queued" }), { status: 200 });
  }
  if (path.endsWith("/stop")) return new Response("{}", { status: 200 });
  if (path.startsWith("/executions/")) return new Response(JSON.stringify({ status: path.includes("live") ? "in-progress" : "scheduled" }), { status: 200 });
  return new Response("{}", { status: 200 });
}) as typeof fetch;

const created: number[] = [];
let failures = 0;
const check = (name: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${extra}`);
  if (!ok) failures++;
};

// 1. Timed-out placement must not ring the phone again from another account.
mode = "timeout";
log.length = 0;
try {
  await placeCall({ patientId: PATIENT, requestedBy: PATIENT, language: "en" } as never);
  check("timeout throws", false);
} catch (e) {
  check("timeout -> 504", (e as { status?: number }).status === 504, String((e as Error).message));
}
check("timeout -> only one POST /call", log.filter((l) => l === "POST /call").length === 1, JSON.stringify(log));
const [t] = await db.select().from(phoneCallsTable).where(eq(phoneCallsTable.patientId, PATIENT)).orderBy(phoneCallsTable.id).then((r) => r.slice(-1));
created.push(t!.id);
check("timeout -> row failed", t!.status === "failed");

// 2. Cancel while placement is in flight: patient is not called.
mode = "slow";
log.length = 0;
const placing = placeCall({ patientId: PATIENT, requestedBy: PATIENT, language: "en" } as never);
await new Promise((r) => setTimeout(r, 500));
const [pending] = await db.select().from(phoneCallsTable).where(eq(phoneCallsTable.patientId, PATIENT)).orderBy(phoneCallsTable.id).then((r) => r.slice(-1));
created.push(pending!.id);
check("in-flight row is pending", pending!.status === "pending");
const canceled = await cancelCall(PATIENT, pending!.id);
check("cancel returns canceled", canceled.status === "canceled");
const result = await placing;
check("placement keeps canceled", result.status === "canceled", result.status);
check("accepted call was stopped", log.includes("POST /call/exec-slow-1/stop"), JSON.stringify(log));
const [after] = await db.select().from(phoneCallsTable).where(eq(phoneCallsTable.id, pending!.id));
check("row stays canceled with execution id", after!.status === "canceled" && after!.executionId === "exec-slow-1");

// 3. Live calls are still refreshed behind many future schedules.
mode = "sweep";
const future = new Date(Date.now() + 2 * 24 * 3600_000);
const old = new Date(Date.now() - 60 * 60_000);
const rows = await db
  .insert(phoneCallsTable)
  .values([
    ...Array.from({ length: 20 }, (_, i) => ({ patientId: PATIENT, toPhone: "+910000000000", language: "en", status: "scheduled", scheduledAt: future, executionId: `exec-future-${i}`, keySlot: 1, updatedAt: old })),
    { patientId: PATIENT, toPhone: "+910000000000", language: "en", status: "ringing", executionId: "exec-live-1", keySlot: 1, updatedAt: new Date() },
  ])
  .returning({ id: phoneCallsTable.id });
created.push(...rows.map((r) => r.id));
log.length = 0;
await sweepCalls();
check("sweep 1 refreshes live call", log.includes("GET /executions/exec-live-1"), `${log.length} requests`);
const firstBatch = log.filter((l) => l.includes("future"));
log.length = 0;
await sweepCalls();
check("sweep 2 refreshes live call again", log.includes("GET /executions/exec-live-1"), `${log.length} requests`);
check("sweep 2 skips just-checked future calls", firstBatch.length > 0 && !log.some((l) => firstBatch.includes(l)), JSON.stringify(log));

await db.delete(phoneCallsTable).where(inArray(phoneCallsTable.id, created));
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
