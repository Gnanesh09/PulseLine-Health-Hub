import { asc, eq, inArray } from "drizzle-orm";
import { db, recordFilesTable, recordPagesTable, type RecordRow } from "@workspace/db";
import { env } from "../config/env";
import { HttpError } from "../lib/http";
import { logger } from "../lib/logger";
import { deleteFiles, downloadFile, imagekitConfigured, uploadFile } from "./imagekit";

/**
 * Storage for the files (pages) of a health record.
 * ImageKit when configured, Postgres otherwise; records created before
 * multi-page uploads keep their single file in `record_files`.
 */
export const ALLOWED_MIME = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

export type IncomingFile = { originalname: string; mimetype: string; size: number; buffer: Buffer };

export type PageInfo = {
  id: number; // 0 = legacy single file
  position: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storage: "imagekit" | "db" | "legacy";
  imagekitPath: string | null;
};

export function checkFiles(files: IncomingFile[], existing = 0): void {
  if (!files.length) throw new HttpError(400, "Attach at least one photo or PDF of the record");
  if (files.length + existing > env.maxUploadFiles) {
    throw new HttpError(400, `A record can hold up to ${env.maxUploadFiles} photos or PDFs`);
  }
  for (const f of files) {
    if (!ALLOWED_MIME.includes(f.mimetype)) {
      throw new HttpError(400, `"${f.originalname}" isn't supported. Use JPG, PNG, WEBP, HEIC or PDF.`);
    }
    if (f.size > env.maxUploadBytes) throw new HttpError(413, `"${f.originalname}" is over 20 MB`);
  }
}

/** Saves files as pages of a record. On an ImageKit failure, nothing is kept. */
export async function storePages(patientId: number, recordId: number, files: IncomingFile[], startPosition = 0): Promise<void> {
  if (!imagekitConfigured()) {
    await db.insert(recordPagesTable).values(
      files.map((f, i) => ({
        recordId,
        position: startPosition + i,
        fileName: f.originalname,
        mimeType: f.mimetype,
        sizeBytes: f.size,
        storage: "db",
        data: f.buffer,
      })),
    );
    return;
  }

  const folder = `/pulseline/patients/${patientId}/records/${recordId}`;
  const results = await Promise.allSettled(files.map((f) => uploadFile(f.buffer, f.originalname, f.mimetype, folder)));
  const failed = results.find((r) => r.status === "rejected");
  if (failed) {
    const uploaded = results.flatMap((r) => (r.status === "fulfilled" ? [r.value.fileId] : []));
    await deleteFiles(uploaded);
    logger.error({ err: String((failed as PromiseRejectedResult).reason) }, "ImageKit upload failed");
    throw new HttpError(502, "Couldn't save the files to storage. Please try again.");
  }
  await db.insert(recordPagesTable).values(
    files.map((f, i) => {
      const stored = (results[i] as PromiseFulfilledResult<{ fileId: string; filePath: string }>).value;
      return {
        recordId,
        position: startPosition + i,
        fileName: f.originalname,
        mimeType: f.mimetype,
        sizeBytes: f.size,
        storage: "imagekit",
        imagekitFileId: stored.fileId,
        imagekitPath: stored.filePath,
      };
    }),
  );
}

export async function listPages(record: Pick<RecordRow, "id" | "fileName" | "mimeType" | "sizeBytes">): Promise<PageInfo[]> {
  const rows = await db
    .select({
      id: recordPagesTable.id,
      position: recordPagesTable.position,
      fileName: recordPagesTable.fileName,
      mimeType: recordPagesTable.mimeType,
      sizeBytes: recordPagesTable.sizeBytes,
      storage: recordPagesTable.storage,
      imagekitPath: recordPagesTable.imagekitPath,
    })
    .from(recordPagesTable)
    .where(eq(recordPagesTable.recordId, record.id))
    .orderBy(asc(recordPagesTable.position), asc(recordPagesTable.id));
  if (rows.length) return rows.map((r) => ({ ...r, storage: r.storage === "imagekit" ? "imagekit" : "db" }));

  const [legacy] = await db
    .select({ recordId: recordFilesTable.recordId })
    .from(recordFilesTable)
    .where(eq(recordFilesTable.recordId, record.id));
  if (!legacy) return [];
  return [{ id: 0, position: 0, fileName: record.fileName, mimeType: record.mimeType, sizeBytes: record.sizeBytes, storage: "legacy", imagekitPath: null }];
}

/** Raw bytes of a Postgres-stored page (legacy or db storage). */
export async function pageBytes(recordId: number, page: PageInfo): Promise<Buffer> {
  if (page.storage === "imagekit" && page.imagekitPath) return downloadFile(page.imagekitPath);
  if (page.storage === "legacy") {
    const [f] = await db.select().from(recordFilesTable).where(eq(recordFilesTable.recordId, recordId));
    if (!f) throw new HttpError(404, "File missing");
    return f.data;
  }
  const [p] = await db.select({ data: recordPagesTable.data }).from(recordPagesTable).where(eq(recordPagesTable.id, page.id));
  if (!p?.data) throw new HttpError(404, "File missing");
  return p.data;
}

/** Bytes for OCR. ImageKit photos are resized and converted to JPEG so the vision model accepts them. */
export async function pageBytesForOcr(recordId: number, page: PageInfo): Promise<{ data: Buffer; mimeType: string }> {
  if (page.storage === "imagekit" && page.imagekitPath && page.mimeType.startsWith("image/")) {
    return { data: await downloadFile(page.imagekitPath, "w-2000,h-2000,c-at_max,q-80,f-jpg"), mimeType: "image/jpeg" };
  }
  return { data: await pageBytes(recordId, page), mimeType: page.mimeType };
}

/** ImageKit ids for a set of records, collected before the DB rows are deleted. */
export async function imagekitIdsForRecords(recordIds: number[]): Promise<string[]> {
  if (!recordIds.length) return [];
  const rows = await db
    .select({ fileId: recordPagesTable.imagekitFileId })
    .from(recordPagesTable)
    .where(inArray(recordPagesTable.recordId, recordIds));
  return rows.flatMap((r) => (r.fileId ? [r.fileId] : []));
}
