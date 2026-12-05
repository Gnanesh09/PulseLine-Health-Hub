import { Router, type IRouter, type Request, type Response } from "express";
import {
  LoginBody,
  SignupOrganizationBody,
  SignupPatientBody,
  TestLoginBody,
} from "@workspace/api-zod";
import { db, organizationsTable, patientProfilesTable, usersTable, type UserRow } from "@workspace/db";
import { and, asc, eq, sql } from "drizzle-orm";
import { env } from "../config/env";
import { HttpError, parseBody } from "../lib/http";
import {
  clearSessionCookie,
  hashPassword,
  setSessionCookie,
  signSession,
  verifyPassword,
} from "../services/auth";
import { validLatLng } from "../services/geo";
import { addTimelineEvent, generatePulseId } from "../services/patient";
import { toOrganization, toUser } from "../services/serializers";
import { getMode } from "../services/settings";

const router: IRouter = Router();

export async function userDto(u: UserRow) {
  let organizationName: string | null = null;
  if (u.organizationId) {
    const [o] = await db.select({ name: organizationsTable.name }).from(organizationsTable).where(eq(organizationsTable.id, u.organizationId));
    organizationName = o?.name ?? null;
  }
  let onboardingComplete = true;
  if (u.role === "patient") {
    const [p] = await db
      .select({ done: patientProfilesTable.onboardingComplete })
      .from(patientProfilesTable)
      .where(eq(patientProfilesTable.userId, u.id));
    onboardingComplete = p?.done ?? false;
  }
  return toUser(u, { organizationName, onboardingComplete });
}

async function sessionResponse(req: Request, res: Response, user: UserRow | null, isTest: boolean, issue = false) {
  let token: string | null = null;
  if (issue && user) {
    token = signSession(user.id, isTest);
    setSessionCookie(req, res, token);
  }
  return { mode: await getMode(), user: user ? await userDto(user) : null, isTestSession: isTest, token };
}

const normEmail = (e: string) => e.trim().toLowerCase();

router.get("/auth/me", async (req, res): Promise<void> => {
  res.json(await sessionResponse(req, res, req.user ?? null, !!req.isTestSession));
});

router.post("/auth/login", async (req, res): Promise<void> => {
  const body = parseBody(LoginBody, req);
  const email = normEmail(body.email);
  const [user] = await db.select().from(usersTable).where(eq(usersTable.email, email));

  if (email === env.adminEmail) {
    // The platform admin password lives only in the environment, never in the DB.
    if (!env.adminPassword) {
      throw new HttpError(401, "Admin login is disabled: PULSELINE_ADMIN_PASSWORD is not set (key not set).");
    }
    if (!user || body.password !== env.adminPassword) throw new HttpError(401, "Incorrect email or password");
  } else {
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      throw new HttpError(401, "Incorrect email or password");
    }
  }
  if (!user.active) throw new HttpError(403, "This account has been deactivated");
  if (user.organizationId) {
    const [org] = await db.select().from(organizationsTable).where(eq(organizationsTable.id, user.organizationId));
    if (org?.status === "rejected") throw new HttpError(403, "This organization's registration was rejected");
  }
  res.json(await sessionResponse(req, res, user, false, true));
});

router.post("/auth/logout", (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get("/auth/test-personas", async (_req, res): Promise<void> => {
  if ((await getMode()) !== "test") {
    res.json([]);
    return;
  }
  const rows = await db
    .select({ user: usersTable, orgName: organizationsTable.name })
    .from(usersTable)
    .leftJoin(organizationsTable, eq(organizationsTable.id, usersTable.organizationId))
    .where(and(eq(usersTable.isDemo, true), eq(usersTable.active, true)))
    .orderBy(
      sql`case ${usersTable.role} when 'patient' then 0 when 'org_admin' then 1 when 'org_staff' then 2 else 3 end`,
      asc(usersTable.id),
    );
  res.json(
    rows.map((r) => ({
      userId: r.user.id,
      name: r.user.name,
      email: r.user.email,
      role: r.user.role,
      description: r.user.demoDescription ?? "",
      organizationName: r.orgName,
    })),
  );
});

router.post("/auth/test-login", async (req, res): Promise<void> => {
  if ((await getMode()) !== "test") throw new HttpError(403, "Test login is only available in test mode");
  const { userId } = parseBody(TestLoginBody, req);
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  if (!user || !user.active) throw new HttpError(404, "Persona not found");
  res.json(await sessionResponse(req, res, user, true, true));
});

router.post("/auth/signup/patient", async (req, res): Promise<void> => {
  const body = parseBody(SignupPatientBody, req);
  const email = normEmail(body.email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "Enter a valid email");
  if (email === env.adminEmail) throw new HttpError(400, "This email is reserved");
  const [exists] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, email));
  if (exists) throw new HttpError(409, "An account with this email already exists");

  const [user] = await db
    .insert(usersTable)
    .values({
      email,
      name: body.name.trim(),
      phone: body.phone?.trim() || null,
      passwordHash: await hashPassword(body.password),
      role: "patient",
      pulseId: await generatePulseId(),
    })
    .returning();
  await db.insert(patientProfilesTable).values({ userId: user!.id, onboardingStep: 1 });
  await addTimelineEvent({
    patientId: user!.id,
    occurredAt: new Date(),
    kind: "signup",
    title: "Joined PulseLine",
    description: "Your Pulse Line starts here.",
    severity: "info",
  });
  res.status(201).json(await sessionResponse(req, res, user!, false, true));
});

/** The spot picked on the sign-up map; both coordinates or neither. */
function orgPoint(b: { latitude?: number; longitude?: number; locationAccuracyM?: number }) {
  if (b.latitude == null && b.longitude == null) return {};
  const p = validLatLng(b.latitude, b.longitude);
  if (!p) throw new HttpError(400, "The map location doesn't look right. Drop the pin again.");
  return { latitude: p.lat, longitude: p.lng, locationAccuracyM: b.locationAccuracyM != null && b.locationAccuracyM >= 0 ? Math.round(b.locationAccuracyM) : null };
}

router.post("/auth/signup/organization", async (req, res): Promise<void> => {
  const body = parseBody(SignupOrganizationBody, req);
  const email = normEmail(body.email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "Enter a valid email");
  const [exists] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, email));
  if (exists) throw new HttpError(409, "An account with this email already exists");

  // Always pending: the PulseLine admin must approve every organization.
  const [org] = await db
    .insert(organizationsTable)
    .values({
      name: body.organizationName.trim(),
      type: body.type,
      status: "pending",
      registrationNumber: body.registrationNumber?.trim() || null,
      email,
      phone: body.phone.trim(),
      address: body.address?.trim() || null,
      city: body.city.trim(),
      state: body.state?.trim() || null,
      pincode: body.pincode?.trim() || null,
      ...orgPoint(body),
      adminName: body.adminName.trim(),
    })
    .returning();
  const [admin] = await db
    .insert(usersTable)
    .values({
      email,
      name: body.adminName.trim(),
      phone: body.phone.trim(),
      passwordHash: await hashPassword(body.password),
      role: "org_admin",
      organizationId: org!.id,
      staffTitle: "admin",
    })
    .returning();
  // Sign the admin in so they can watch their approval status.
  setSessionCookie(req, res, signSession(admin!.id));
  res.status(201).json(toOrganization(org!, 1));
});

export default router;
