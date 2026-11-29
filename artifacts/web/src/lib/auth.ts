"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetSessionQueryKey,
  listTestPersonas,
  testLogin,
  useGetSession,
  type Session,
  type UserRole,
} from "@workspace/api-client-react";

/** Which part of the product a role lands in after sign-in. */
export function homeForRole(role: UserRole | undefined | null): string {
  switch (role) {
    case "super_admin":
      return "/admin";
    case "org_admin":
    case "org_staff":
      return "/org";
    case "patient":
      return "/app";
    default:
      return "/signin";
  }
}

/** Patients who have not finished onboarding go to the onboarding flow. */
export function landingForSession(session: Session | undefined): string {
  const user = session?.user;
  if (!user) return "/signin";
  if (user.role === "patient" && !user.onboardingComplete) return "/onboarding";
  return homeForRole(user.role);
}

export type Area = "patient" | "org" | "admin";

const AREA_ROLES: Record<Area, UserRole[]> = {
  patient: ["patient"],
  org: ["org_admin", "org_staff"],
  admin: ["super_admin"],
};

/**
 * Guard for a product area.
 *
 * - Production mode: no user (or wrong role) -> redirect to /signin.
 * - Test mode (no auth): automatically signs in as the first demo persona
 *   for the area, so every screen opens without credentials.
 *
 * Returns the session query so pages can read `data.user`.
 */
export function useAreaGuard(area: Area) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useGetSession();
  const attempted = useRef(false);

  const user = session.data?.user ?? null;
  const allowed = AREA_ROLES[area];
  const ok = !!user && allowed.includes(user.role);

  useEffect(() => {
    if (session.isLoading || !session.data || ok) return;

    if (session.data.mode === "test" && !attempted.current) {
      attempted.current = true;
      (async () => {
        const personas = await listTestPersonas();
        const persona = personas.find((p) => allowed.includes(p.role));
        if (!persona) {
          router.replace("/signin");
          return;
        }
        const next = await testLogin({ userId: persona.userId });
        queryClient.setQueryData(getGetSessionQueryKey(), next);
        await queryClient.invalidateQueries();
      })().catch(() => router.replace("/signin"));
      return;
    }

    if (session.data.mode === "production") {
      router.replace(user ? landingForSession(session.data) : "/signin");
    }
  }, [session.isLoading, session.data, ok, user, allowed, router, queryClient]);

  return { ...session, user, ready: ok };
}
