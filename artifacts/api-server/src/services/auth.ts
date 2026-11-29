import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Request, Response } from "express";
import { db, usersTable, type UserRow } from "@workspace/db";
import { and, asc, eq } from "drizzle-orm";
import { env } from "../config/env";

export const SESSION_COOKIE = "pl_session";
const SESSION_DAYS = 14;

type TokenPayload = { sub: number; test?: boolean };

export const hashPassword = (pw: string) => bcrypt.hash(pw, 10);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

export function signSession(userId: number, isTest = false): string {
  return jwt.sign({ sub: userId, test: isTest } satisfies TokenPayload, env.sessionSecret, {
    expiresIn: `${SESSION_DAYS}d`,
  });
}

export function setSessionCookie(req: Request, res: Response, token: string) {
  const secure = req.secure || req.headers["x-forwarded-proto"] === "https";
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    maxAge: SESSION_DAYS * 24 * 3600_000,
    path: "/",
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

/** Reads the session from the httpOnly cookie (web) or a Bearer token (mobile). */
export async function readSession(req: Request): Promise<{ user: UserRow | null; isTest: boolean }> {
  const header = req.headers.authorization;
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  const token = bearer ?? (req.cookies?.[SESSION_COOKIE] as string | undefined);
  return userFromToken(token);
}

/** Verifies a session token (cookie value or Bearer) and loads the active user. */
export async function userFromToken(token: string | undefined | null): Promise<{ user: UserRow | null; isTest: boolean }> {
  if (!token) return { user: null, isTest: false };
  try {
    const payload = jwt.verify(token, env.sessionSecret) as unknown as TokenPayload;
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, Number(payload.sub)));
    if (!user || !user.active) return { user: null, isTest: false };
    return { user, isTest: !!payload.test };
  } catch {
    return { user: null, isTest: false };
  }
}

export type Area = "patient" | "org" | "admin";
export const AREA_ROLES: Record<Area, string[]> = {
  patient: ["patient"],
  org: ["org_admin", "org_staff"],
  admin: ["super_admin"],
};

/** Demo persona used in test mode when nobody is signed in for an area. */
export async function demoUserFor(area: Area): Promise<UserRow | null> {
  const role = area === "patient" ? "patient" : area === "admin" ? "super_admin" : "org_admin";
  const [u] = await db
    .select()
    .from(usersTable)
    .where(and(eq(usersTable.role, role), eq(usersTable.isDemo, true), eq(usersTable.active, true)))
    .orderBy(asc(usersTable.id))
    .limit(1);
  return u ?? null;
}
