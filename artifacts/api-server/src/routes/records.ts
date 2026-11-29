import { Router, type IRouter, type Request } from "express";
import multer from "multer";
import { db, encountersTable, familyLinksTable, recordFilesTable, recordsTable, type UserRow } from "@workspace/db";
import { and, desc, eq } from "drizzle-orm";
import { env } from "../config/env";
import { HttpError, idParam, notFound } from "../lib/http";
import { currentUser, requireAnyUser, requireArea } from "../middlewares/session";
import { toRecord } from "../services/serializers";
import { deleteRecordVectors } from "../ai/rag";
import { enqueue } from "../worker/queue";

const router: IRouter = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.maxUploadBytes, files: 1 } });

const ALLOWED = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];
const RECORD_TYPES = ["prescription", "lab_report", "imaging", "discharge_summary", "insurance", "other"];

router.get("/patient/records", requireArea("patient"), async (req, res): Promise<void> => {
  const me = currentUser(req);
  const rows = await db.select().from(recordsTable).where(eq(recordsTable.patientId, me.id)).orderBy(desc(recordsTable.createdAt));
  res.json(rows.map((r) => toRecord(r)));
});

router.post("/patient/records", requireArea("patient"), upload.single("file"), async (req, res): Promise<void> => {
  const me = currentUser(req);
  const file = req.file;
  if (!file) throw new HttpError(400, "Attach a PDF or photo of the record");
  if (!ALLOWED.includes(file.mimetype)) throw new HttpError(400, "Only PDF, JPG, PNG or WEBP files are supported");
  const body = req.body as { title?: string; recordType?: string };
  const title = body.title?.trim() || file.originalname.replace(/\.[a-z0-9]+$/i, "").slice(0, 80) || "Health record";
  const recordType = body.recordType && RECORD_TYPES.includes(body.recordType) ? body.recordType : "other";

  const record = await db.transaction(async (tx) => {
    const [r] = await tx
      .insert(recordsTable)
      .values({ patientId: me.id, title, recordType, fileName: file.originalname, mimeType: file.mimetype, sizeBytes: file.size, status: "queued" })
      .returning();
    await tx.insert(recordFilesTable).values({ recordId: r!.id, data: file.buffer });
    return r!;
  });
  const taskId = await enqueue("record_analyze", { recordId: record.id }, { type: "record", id: record.id });
  const [updated] = await db.update(recordsTable).set({ taskId }).where(eq(recordsTable.id, record.id)).returning();
  res.status(201).json(toRecord(updated!));
});

router.get("/patient/records/:id", requireArea("patient"), async (req, res): Promise<void> => {
  const me = currentUser(req);
  const [row] = await db.select().from(recordsTable).where(and(eq(recordsTable.id, idParam(req)), eq(recordsTable.patientId, me.id)));
  if (!row) throw notFound("Record not found");
  res.json(toRecord(row, { includeText: true }));
});

router.delete("/patient/records/:id", requireArea("patient"), async (req, res): Promise<void> => {
  const me = currentUser(req);
  const id = idParam(req);
  const [row] = await db.delete(recordsTable).where(and(eq(recordsTable.id, id), eq(recordsTable.patientId, me.id))).returning();
  if (row) await deleteRecordVectors(me.id, id);
  res.status(204).end();
});

router.post("/patient/records/:id/reanalyze", requireArea("patient"), async (req, res): Promise<void> => {
  const me = currentUser(req);
  const id = idParam(req);
  const [row] = await db.select().from(recordsTable).where(and(eq(recordsTable.id, id), eq(recordsTable.patientId, me.id)));
  if (!row) throw notFound("Record not found");
  if (row.status === "processing") throw new HttpError(409, "This record is already being read");
  const taskId = await enqueue("record_analyze", { recordId: id }, { type: "record", id });
  const [updated] = await db
    .update(recordsTable)
    .set({ status: "queued", error: null, taskId })
    .where(eq(recordsTable.id, id))
    .returning();
  res.json(toRecord(updated!));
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
  const [row] = await db
    .select({ r: recordsTable, f: recordFilesTable })
    .from(recordsTable)
    .innerJoin(recordFilesTable, eq(recordFilesTable.recordId, recordsTable.id))
    .where(eq(recordsTable.id, id));
  if (!row) throw notFound("File not found");
  if (!(await canViewPatientFiles(user, row.r.patientId, req))) throw new HttpError(403, "You can't view this file");
  res.setHeader("Content-Type", row.r.mimeType);
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(row.r.fileName)}"`);
  res.setHeader("Cache-Control", "private, max-age=300");
  res.send(row.f.data);
});

export default router;
