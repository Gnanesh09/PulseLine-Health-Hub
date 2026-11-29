import type { NextFunction, Request, Response } from "express";
import type { UserRow } from "@workspace/db";
import { AREA_ROLES, demoUserFor, readSession, type Area } from "../services/auth";
import { getMode } from "../services/settings";
import { HttpError } from "../lib/http";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserRow | null;
      isTestSession?: boolean;
    }
  }
}

/** Attaches the signed-in user (if any) to every request. */
export async function attachSession(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const { user, isTest } = await readSession(req);
  req.user = user;
  req.isTestSession = isTest;
  next();
}

/**
 * Guards a product area.
 * - Production mode: requires a signed-in user with a matching role.
 * - Test mode (no auth): if nobody suitable is signed in, the request runs
 *   as the area's demo persona so every screen works without credentials.
 */
export function requireArea(area: Area) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const allowed = AREA_ROLES[area];
    if (req.user && allowed.includes(req.user.role)) return next();
    const mode = await getMode();
    if (mode === "test") {
      const demo = await demoUserFor(area);
      if (demo) {
        req.user = demo;
        req.isTestSession = true;
        return next();
      }
    }
    if (!req.user) throw new HttpError(401, "Please sign in");
    throw new HttpError(403, "You do not have access to this area");
  };
}

/** Signed-in user of any role (or a test persona for the given fallback area). */
export function requireAnyUser(fallback: Area = "patient") {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (req.user) return next();
    if ((await getMode()) === "test") {
      const demo = await demoUserFor(fallback);
      if (demo) {
        req.user = demo;
        req.isTestSession = true;
        return next();
      }
    }
    throw new HttpError(401, "Please sign in");
  };
}

export function currentUser(req: Request): UserRow {
  if (!req.user) throw new HttpError(401, "Please sign in");
  return req.user;
}
