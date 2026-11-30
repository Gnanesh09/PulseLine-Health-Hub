import { Router, type IRouter, type Request } from "express";
import multer from "multer";
import {
  db,
  encountersTable,
  familyLinksTable,
  recordPagesTable,
  recordsTable,
  timelineEventsTable,
  type RecordRow,
  type UserRow,
} from "@workspace/db";
import { UpdateRecordBody } from "@workspace/api-zod";
import { and, desc, eq, sql } from "drizzle-orm";
import { env } from "../config/env";
import { HttpError, idParam, notFound, parseBody } from "../lib/http";
import { currentUser, requireAnyUser, requireArea } from "../middlewares/session";
import { toRecord } from "../services/serializers";
import { deleteFiles, signedUrl } from "../services/imagekit";
import { checkFiles, imagekitIdsForRecords, listPages, pageBytes, storePages, type IncomingFile } from "../services/recordFiles";
import { deleteRecordVectors } from "../ai/rag";
import { enqueue } from "../worker/queue";

const router: IRouter = Router();

/** One "send" = one record of up to 10 photos/PDFs, each up to 20 MB. */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadBytes, files: env.maxUploadFiles },
});
const uploadFiles = upload.fields([
  { name: "files", maxCount: env.maxUploadFiles },
  { name: "file", maxCount: 1 }, // older clients
]);

const RECORD_TYPES = ["prescription", "lab_report", "imaging", "discharge_summary", "insurance", "other"];

function incomingFiles(req: Request): IncomingFile[] {
  const f = req.files as Record<string, Express.Multer.File[]> | undefined;
  return [...(f?.files ?? []), ...(f?.file ?? [])];
}

async function ownRecord(req: Request): Promise<RecordRow> {
  const me = currentUser(req);
  const [row] = await db.select().from(recordsTable).where(and(eq(recordsTable.id, idParam(req)), eq(recordsTable.patientId, me.id)));
  if (!row) throw notFound("Record not found");
  return row;
}

async function detail(row: RecordRow) {
  return toRecord(row, { includeText: true, pages: await listPages(row) });
}

/** Queue a fresh read of the record and return the updated row. */
async function requeue(recordId: number): Promise<RecordRow> {
  const taskId = await enqueue("record_analyze", { recordId }, { type: "record", id: recordId });
  const [updated] = await db
    .update(recordsTable)
    .set({ status: "queued", error: null, taskId })
    .where(eq(recordsTable.id, recordId))
    .returning();
  return updated!;
}

/** Keeps the record's summary columns (first file, total size, count) in sync with its pages. */
async function syncPageSummary(recordId: number): Promise<void> {
  const pages = await db
    .select({ fileName: recordPagesTable.fileName, mimeType: recordPagesTable.mimeType, sizeBytes: recordPagesTable.sizeBytes })
    .from(recordPagesTable)
    .where(eq(recordPagesTable.recordId, recordId))
    .orderBy(recordPagesTable.position, recordPagesTable.id);
  if (!pages.length) return;
  await db
    .update(recordsTable)
    .set({
      fileName: pages[0]!.fileName,
      mimeType: pages[0]!.mimeType,
      sizeBytes: pages.reduce((n, p) => n + p.sizeBytes, 0),
      pageCount: pages.length,
    })
    .where(eq(recordsTable.id, recordId));
}

router.get("/patient/records", requireArea("patient"), async (req, res): Promise<void> => {
  const me = currentUser(req);
  const rows = await db.select().from(recordsTable).where(eq(recordsTable.patientId, me.id)).orderBy(desc(recordsTable.createdAt));
  res.json(rows.map((r) => toRecord(r)));
});

router.post("/patient/records", requireArea("patient"), uploadFiles, async (req, res): Promise<void> => {
  const me = currentUser(req);
  const files = incomingFiles(req);
  checkFiles(files);
  const body = req.body as { title?: string; recordType?: string };
  const first = files[0]!;
  const title = body.title?.trim().slice(0, 120) || first.originalname.replace(/\.[a-z0-9]+$/i, "").slice(0, 80) || "Health record";
  const recordType = body.recordType && RECORD_TYPES.includes(body.recordType) ? body.recordType : "other";

  const [record] = await db
    .insert(recordsTable)
    .values({
      patientId: me.id,
      title,
      recordType,
      fileName: first.originalname,
      mimeType: first.mimetype,
      sizeBytes: files.reduce((n, f) => n + f.size, 0),
      pageCount: files.length,
      status: "queued",
    })
    .returning();
  try {
    await storePages(me.id, record!.id, files);
  } catch (err) {
    await db.delete(recordsTable).where(eq(recordsTable.id, record!.id));
    throw err;
  }
  const updated = await requeue(record!.id);
  res.status(201).json(toRecord(updated));
});

router.get("/patient/records/:id", requireArea("patient"), async (req, res): Promise<void> => {
  res.json(await detail(await ownRecord(req)));
});

router.patch("/patient/records/:id", requireArea("patient"), async (req, res): Promise<void> => {
  const row = await ownRecord(req);
  const body = parseBody(UpdateRecordBody, req);
  const patch: Partial<typeof recordsTable.$inferInsert> = {};
  if (body.title !== undefined) patch.title = body.title.trim();
  if (body.recordType !== undefined) patch.recordType = body.recordType;
  if (body.recordDate !== undefined) patch.recordDate = body.recordDate ? body.recordDate.toISOString().slice(0, 10) : null;
  if (body.issuer !== undefined) patch.issuer = body.issuer?.trim() || null;
  if (patch.title === "") throw new HttpError(400, "Title can't be empty");
  if (!Object.keys(patch).length) {
    res.json(await detail(row));
    return;
  }
  const [updated] = await db.update(recordsTable).set(patch).where(eq(recordsTable.id, row.id)).returning();
  if (patch.title || patch.recordDate !== undefined) {
    const occurredAt = updated!.recordDate ? new Date(`${updated!.recordDate}T09:00:00+05:30`) : undefined;
    await db
      .update(timelineEventsTable)
      .set({ title: updated!.title, ...(occurredAt ? { occurredAt } : {}) })
      .where(and(eq(timelineEventsTable.refType, "record"), eq(timelineEventsTable.refId, row.id)));
  }
  res.json(await detail(updated!));
});

router.delete("/patient/records/:id", requireArea("patient"), async (req, res): Promise<void> => {
  const me = currentUser(req);
  const id = idParam(req);
  const fileIds = await imagekitIdsForRecords([id]);
  const [row] = await db.delete(recordsTable).where(and(eq(recordsTable.id, id), eq(recordsTable.patientId, me.id))).returning();
  if (row) {
    await db.delete(timelineEventsTable).where(and(eq(timelineEventsTable.refType, "record"), eq(timelineEventsTable.refId, id)));
    await deleteRecordVectors(me.id, id);
    await deleteFiles(fileIds);
  }
  res.status(204).end();
});

router.post("/patient/records/:id/pages", requireArea("patient"), uploadFiles, async (req, res): Promise<void> => {
  const row = await ownRecord(req);
  if (row.status === "processing") throw new HttpError(409, "This record is being read. Try again in a moment.");
  const files = incomingFiles(req);
  const pages = await listPages(row);
  if (pages.some((p) => p.storage === "legacy")) {
    throw new HttpError(400, "This older record can't take more files. Upload them as a new record.");
  }
  checkFiles(files, pages.length);
  const nextPos = pages.reduce((n, p) => Math.max(n, p.position + 1), 0);
  await storePages(row.patientId, row.id, files, nextPos);
  await syncPageSummary(row.id);
  await requeue(row.id);
  const [fresh] = await db.select().from(recordsTable).where(eq(recordsTable.id, row.id));
  res.json(await detail(fresh!));
});

router.delete("/patient/records/:id/pages/:pageId", requireArea("patient"), async (req, res): Promise<void> => {
  const row = await ownRecord(req);
  if (row.status === "processing") throw new HttpError(409, "This record is being read. Try again in a moment.");
  const pageId = idParam(req, "pageId");
  const [{ count } = { count: 0 }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(recordPagesTable)
    .where(eq(recordPagesTable.recordId, row.id));
  const [page] = await db
    .select({ id: recordPagesTable.id, fileId: recordPagesTable.imagekitFileId })
    .from(recordPagesTable)
    .where(and(eq(recordPagesTable.id, pageId), eq(recordPagesTable.recordId, row.id)));
  if (!page) throw notFound("File not found");
  if (count <= 1) throw new HttpError(400, "This is the only file in the record. Delete the record instead.");
  await db.delete(recordPagesTable).where(eq(recordPagesTable.id, page.id));
  if (page.fileId) await deleteFiles([page.fileId]);
  await syncPageSummary(row.id);
  await requeue(row.id);
  const [fresh] = await db.select().from(recordsTable).where(eq(recordsTable.id, row.id));
  res.json(await detail(fresh!));
});

router.post("/patient/records/:id/reanalyze", requireArea("patient"), async (req, res): Promise<void> => {
  const row = await ownRecord(req);
  if (row.status === "processing") throw new HttpError(409, "This record is already being read");
  res.json(toRecord(await requeue(row.id)));
});

/** Who may open the original file: the owner, family with access, or staff of an org with a visit. */
async function canViewPatientFiles(user: UserRow, patientId: number, req: Request): Promise<boolean> {
  if (user.id === patientId || user.role === "super_admin") return true;
  if (user.role === "patient") {
    const [link] = await db
      .select({ id: familyLinksTable.id })
      .from(familyLinksTable)
      .where(and(eq(familyLinksTable.ownerUserId, user.id), eq(familyLinksTable.memberUserId, patientId)));
    return !!link;
  }
  if (user.organizationId) {
    const [enc] = await db
      .select({ id: encountersTable.id })
      .from(encountersTable)
      .where(and(eq(encountersTable.organizationId, user.organizationId), eq(encountersTable.patientId, patientId)));
    return !!enc;
  }
  void req;
  return false;
}

router.get("/patient/records/:id/file", requireAnyUser("patient"), async (req, res): Promise<void> => {
  const user = currentUser(req);
  const id = idParam(req);
  const [record] = await db.select().from(recordsTable).where(eq(recordsTable.id, id));
  if (!record) throw notFound("File not found");
  if (!(await canViewPatientFiles(user, record.patientId, req))) throw new HttpError(403, "You can't view this file");

  const pages = await listPages(record);
  const wanted = Number(req.query.page);
  const page = Number.isInteger(wanted) && wanted > 0 ? pages.find((p) => p.id === wanted) : pages[0];
  if (!page) throw notFound("File not found");
  const thumb = req.query.thumb === "1" && page.mimeType.startsWith("image/");

  if (page.storage === "imagekit" && page.imagekitPath) {
    // Private ImageKit file: hand out a short-lived signed URL.
    res.setHeader("Cache-Control", "private, max-age=60");
    res.redirect(302, signedUrl(page.imagekitPath, { transform: thumb ? "w-480,h-480,c-at_max,q-70,f-jpg" : undefined, expireSeconds: 600 }));
    return;
  }
  const data = await pageBytes(record.id, page);
  res.setHeader("Content-Type", page.mimeType);
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(page.fileName)}"`);
  res.setHeader("Cache-Control", "private, max-age=300");
  res.send(data);
});

export default router;
