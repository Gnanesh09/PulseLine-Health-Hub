import crypto from "node:crypto";
import { env } from "../config/env";
import { logger } from "../lib/logger";

/**
 * ImageKit storage for report photos and PDFs.
 *
 * Every file is uploaded as a *private* file, so it can only be opened through
 * a short-lived signed URL that the API hands out after its own access check.
 * When the IMAGEKIT_* keys are not set the caller stores bytes in Postgres instead.
 */
const UPLOAD_URL = "https://upload.imagekit.io/api/v1/files/upload";
const API_URL = "https://api.imagekit.io/v1";

export function imagekitConfigured(): boolean {
  return !!(env.imagekitPrivateKey && env.imagekitUrlEndpoint);
}

function authHeader(): string {
  return `Basic ${Buffer.from(`${env.imagekitPrivateKey}:`).toString("base64")}`;
}

export type StoredFile = { fileId: string; filePath: string };

function safeName(name: string): string {
  const clean = name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return clean.slice(-80) || "file";
}

export async function uploadFile(data: Buffer, fileName: string, mimeType: string, folder: string): Promise<StoredFile> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(data)], { type: mimeType }), safeName(fileName));
  form.append("fileName", safeName(fileName));
  form.append("folder", folder);
  form.append("isPrivateFile", "true");
  form.append("useUniqueFileName", "true");
  const res = await fetch(UPLOAD_URL, { method: "POST", headers: { Authorization: authHeader() }, body: form });
  const body = (await res.json().catch(() => ({}))) as { fileId?: string; filePath?: string; message?: string };
  if (!res.ok || !body.fileId || !body.filePath) {
    throw new Error(`ImageKit upload failed (${res.status}): ${body.message ?? "no file id returned"}`);
  }
  return { fileId: body.fileId, filePath: body.filePath };
}

/** Deletes files; failures are logged, never thrown, so a DB delete is never blocked. */
export async function deleteFiles(fileIds: string[]): Promise<void> {
  if (!fileIds.length || !imagekitConfigured()) return;
  try {
    const res = await fetch(`${API_URL}/files/batch/deleteByFileIds`, {
      method: "POST",
      headers: { Authorization: authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ fileIds }),
    });
    if (!res.ok) logger.warn({ status: res.status, body: await res.text().catch(() => "") }, "ImageKit delete failed");
  } catch (err) {
    logger.warn({ err: String(err) }, "ImageKit delete failed");
  }
}

/**
 * Signed URL for a private file. `transform` is an ImageKit transformation
 * string such as "w-400,h-400,c-at_max" (thumbnails) or "w-2000,q-80,f-jpg" (OCR).
 */
export function signedUrl(filePath: string, opts: { transform?: string; expireSeconds?: number } = {}): string {
  const path = filePath.replace(/^\/+/, "");
  const rel = opts.transform ? `tr:${opts.transform}/${path}` : path;
  const expiry = Math.floor(Date.now() / 1000) + (opts.expireSeconds ?? 300);
  const signature = crypto.createHmac("sha1", env.imagekitPrivateKey!).update(`${rel}${expiry}`).digest("hex");
  return `${env.imagekitUrlEndpoint}/${rel}?ik-t=${expiry}&ik-s=${signature}`;
}

/** Downloads a private file (optionally transformed) — used by the OCR worker. */
export async function downloadFile(filePath: string, transform?: string): Promise<Buffer> {
  const res = await fetch(signedUrl(filePath, { transform, expireSeconds: 120 }));
  if (!res.ok) throw new Error(`Couldn't fetch the file from ImageKit (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}
