import { db, encountersTable, evalRunsTable, recordsTable, timelineEventsTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { generatePatientBrief } from "../ai/agents/clinicalAgents";
import { extract, ocr } from "../ai/agents/recordAgent";
import { judgeRun, runEvalSuite } from "../ai/evals";
import { KeyMissingError } from "../ai/groq";
import { indexRecord } from "../ai/rag";
import { Trace } from "../ai/tracer";
import { addTimelineEvent, createNudge, patientContextText } from "../services/patient";
import { listPages, pageBytesForOcr } from "../services/recordFiles";
import { registerHandler } from "./queue";
import { logger } from "../lib/logger";

/** Wires each async agent task type to its implementation. */
export function registerTaskHandlers() {
  registerHandler("record_analyze", async (payload) => analyzeRecord(Number(payload.recordId)));
  registerHandler("encounter_summary", async (payload) => buildEncounterBrief(Number(payload.encounterId)));
  registerHandler("eval_run", async (payload) => {
    const id = Number(payload.evalRunId);
    try {
      await runEvalSuite(id);
    } catch (err) {
      // Not retried: a partial suite would duplicate cases.
      await db.update(evalRunsTable).set({ status: "failed", finishedAt: new Date() }).where(eq(evalRunsTable.id, id));
      logger.error({ err: String(err), evalRunId: id }, "Eval suite failed");
    }
  });
  registerHandler("judge_run", async (payload) => {
    await judgeRun(Number(payload.runId));
  });
}

async function analyzeRecord(recordId: number) {
  const [record] = await db.select().from(recordsTable).where(eq(recordsTable.id, recordId));
  if (!record) return;
  const pages = await listPages(record);
  if (!pages.length) return;
  await db.update(recordsTable).set({ status: "processing", error: null }).where(eq(recordsTable.id, recordId));
  const trace = new Trace(
    "record_analysis",
    "upload",
    record.patientId,
    `${record.title} (${pages.length === 1 ? record.mimeType : `${pages.length} files`})`,
  );

  try {
    // Read every page; one unreadable page doesn't sink the others.
    const texts: string[] = [];
    const pageErrors: string[] = [];
    for (const page of pages) {
      try {
        const { data, mimeType } = await pageBytesForOcr(recordId, page);
        const t = await ocr(trace, data, mimeType);
        texts.push(pages.length > 1 ? `--- Page ${texts.length + pageErrors.length + 1} (${page.fileName}) ---\n${t}` : t);
      } catch (err) {
        if (err instanceof KeyMissingError) {
          throw new Error("AI key not set (GROQ_API_KEY) — photos can't be read yet. PDFs with text still work.");
        }
        pageErrors.push(`${page.fileName}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (!texts.length) throw new Error(pageErrors[0]?.replace(/^[^:]+: /, "") ?? "Couldn't read this record");
    const text = texts.join("\n\n").slice(0, 60_000);
    if (pageErrors.length) trace.note("ocr", "Some files unreadable", "skipped", pageErrors.join("; "));

    let analysis: Awaited<ReturnType<typeof extract>> | null = null;
    try {
      analysis = await extract(trace, text, record.title);
    } catch (err) {
      if (!(err instanceof KeyMissingError) && !trace.degraded) throw err;
      trace.note("extract", "Extract findings", "skipped", "LLM unavailable — text stored without analysis");
    }

    const detectedMeds = analysis?.medications ?? [];
    const [updated] = await db
      .update(recordsTable)
      .set({
        status: "ready",
        extractedText: text,
        title: analysis?.title && record.title.length < 4 ? analysis.title : record.title,
        recordType: record.recordType === "other" && analysis?.recordType ? analysis.recordType : record.recordType,
        recordDate: record.recordDate ?? analysis?.recordDate ?? null,
        issuer: record.issuer ?? analysis?.issuer ?? null,
        aiSummary: analysis?.summary || (analysis ? null : "Text saved. AI summary unavailable — GROQ_API_KEY not set."),
        findings: analysis?.findings ?? [],
        medicationsDetected: detectedMeds.map((m) => [m.name, m.dosage, m.frequency].filter(Boolean).join(" ")),
        tags: analysis?.tags ?? [],
        error: null,
      })
      .where(eq(recordsTable.id, recordId))
      .returning();

    const indexed = await trace.step("index", "Index for search", () => indexRecord(updated!));
    if (indexed) await db.update(recordsTable).set({ vectorIndexed: true }).where(eq(recordsTable.id, recordId));

    const abnormal = (analysis?.findings ?? []).filter((f) => f.flag && f.flag !== "normal");
    // A re-read replaces the record's timeline entry instead of adding a second one.
    await db
      .delete(timelineEventsTable)
      .where(and(eq(timelineEventsTable.refType, "record"), eq(timelineEventsTable.refId, recordId)));
    const occurred = updated!.recordDate ? new Date(`${updated!.recordDate}T09:00:00+05:30`) : new Date();
    await addTimelineEvent({
      patientId: record.patientId,
      occurredAt: occurred,
      kind: updated!.recordType === "lab_report" ? "lab" : "record",
      title: updated!.title,
      description: updated!.aiSummary,
      severity: abnormal.some((f) => f.flag === "critical") ? "critical" : abnormal.length ? "attention" : "info",
      refType: "record",
      refId: recordId,
    });

    // Proactive follow-ups become AI quick prompts above the nav.
    if (detectedMeds.length) {
      await createNudge({
        patientId: record.patientId,
        kind: "approval",
        title: `Add ${detectedMeds.length} medicine${detectedMeds.length === 1 ? "" : "s"} from "${updated!.title}"?`,
        body: detectedMeds.map((m) => `${m.name}${m.dosage ? ` ${m.dosage}` : ""}`).join(", ") + " — with daily reminders.",
        priority: "high",
        options: [
          { id: "yes", label: "Add with reminders" },
          { id: "no", label: "Not now" },
        ],
        sourceAgent: "record_analysis",
        dedupeKey: `record-meds-${recordId}`,
        payload: { action: "add_medications", recordId, medications: detectedMeds },
      });
    }
    if (abnormal.length) {
      await createNudge({
        patientId: record.patientId,
        kind: "insight",
        title: `${abnormal.length} value${abnormal.length === 1 ? "" : "s"} outside normal range`,
        body: abnormal
          .slice(0, 3)
          .map((f) => `${f.label} ${f.value}${f.unit ? ` ${f.unit}` : ""} (${f.flag})`)
          .join(", "),
        priority: abnormal.some((f) => f.flag === "critical") ? "critical" : "normal",
        options: [{ id: "ok", label: "Got it" }],
        sourceAgent: "record_analysis",
        dedupeKey: `record-abnormal-${recordId}`,
      });
    }
    const runId = await trace.finish({ output: updated!.aiSummary ?? "" });
    return { runId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db.update(recordsTable).set({ status: "failed", error: msg }).where(eq(recordsTable.id, recordId));
    const runId = await trace.finish({ output: msg, status: "error" });
    return { runId };
  }
}

async function buildEncounterBrief(encounterId: number) {
  const [enc] = await db.select().from(encountersTable).where(eq(encountersTable.id, encounterId));
  if (!enc) return;
  await db.update(encountersTable).set({ summaryStatus: "running" }).where(eq(encountersTable.id, encounterId));
  const trace = new Trace("patient_brief", "qr_scan", enc.doctorId, `Encounter ${encounterId}: ${enc.reason ?? "no reason"}`);
  try {
    const ctx = await patientContextText(enc.patientId);
    const brief = await generatePatientBrief(trace, { patientContext: ctx, patientId: enc.patientId, reason: enc.reason });
    await db.update(encountersTable).set({ brief, summaryStatus: "succeeded" }).where(eq(encountersTable.id, encounterId));
    const runId = await trace.finish({ output: JSON.stringify(brief) });
    return { runId };
  } catch (err) {
    await db.update(encountersTable).set({ summaryStatus: "failed" }).where(eq(encountersTable.id, encounterId));
    await trace.finish({ output: String(err), status: "error" });
    throw err;
  }
}
