import type { ErrorRequestHandler, Request } from "express";
import { ZodError, type ZodType } from "zod";
import { logger } from "./logger";

/** Throw from any handler to return a JSON error with a status code. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what = "Not found") => new HttpError(404, what);
export const badRequest = (msg: string) => new HttpError(400, msg);
export const forbidden = (msg = "Forbidden") => new HttpError(403, msg);

/** Validate a request body against a generated Zod schema. */
export function parseBody<T>(schema: ZodType<T>, req: Request): T {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    const first = result.error.issues[0];
    // Zod reports a bad date string as "expected date, received Date"; say what is wrong instead.
    const msg = first && /expected date/i.test(first.message) ? "is not a valid date" : first?.message;
    throw badRequest(first ? `${first.path.join(".") || "body"}: ${msg}` : "Invalid body");
  }
  return result.data;
}

export function idParam(req: Request, name = "id"): number {
  const raw = req.params[name];
  const id = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest(`Invalid ${name}`);
  return id;
}

export function queryString(req: Request, name: string): string | undefined {
  const v = req.query[name];
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: err.issues[0]?.message ?? "Invalid request" });
    return;
  }
  if (err && typeof err === "object" && "code" in err && err.code === "LIMIT_FILE_SIZE") {
    res.status(413).json({
      error: req.path.includes("/records") ? "A file is too large. Each photo or PDF can be up to 20 MB." : "File is too large",
    });
    return;
  }
  if (err && typeof err === "object" && "code" in err && (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE")) {
    res.status(400).json({
      error: req.path.includes("/records") ? "You can send up to 10 photos or PDFs at a time." : "Send one file at a time",
    });
    return;
  }
  // Drizzle refuses an UPDATE with an empty SET (a PATCH body with no known fields).
  if (err instanceof Error && err.message === "No values to set") {
    res.status(400).json({ error: "Nothing to update" });
    return;
  }
  // Postgres invalid input (bad enum value, out-of-range number): the client sent something we can't store.
  const pgCode = (err as { code?: unknown; cause?: { code?: unknown } } | null)?.code ?? (err as { cause?: { code?: unknown } } | null)?.cause?.code;
  if (pgCode === "22P02" || pgCode === "22003" || pgCode === "22007" || pgCode === "22008") {
    (req.log ?? logger).warn({ err }, "Rejected invalid value");
    res.status(400).json({ error: "One of the values isn't valid" });
    return;
  }
  (req.log ?? logger).error({ err }, "Unhandled error");
  res.status(500).json({ error: "Something went wrong" });
};

export function iso(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  return (d instanceof Date ? d : new Date(d)).toISOString();
}

export function ageFromDob(dob: string | null | undefined): number | null {
  if (!dob) return null;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  return age;
}

export function truncate(s: string | null | undefined, n: number): string | null {
  if (!s) return null;
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
