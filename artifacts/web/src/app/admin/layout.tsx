"use client";

import type { ReactNode } from "react";
import { Gauge, Building2, Users, SlidersHorizontal, LayoutTemplate, Activity, FlaskConical } from "lucide-react";
import { useGetSystemStatus, useAdminListOrganizations, getAdminListOrganizationsQueryKey } from "@workspace/api-client-react";
import { useAreaGuard } from "@/lib/auth";
import { Shell, FullLoader, Pill, type NavItem } from "@/components/org/kit";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { user, ready } = useAreaGuard("admin");
  const status = useGetSystemStatus();
  const pendingParams = { status: "pending" as const };
  const pending = useAdminListOrganizations(pendingParams, { query: { enabled: ready, queryKey: getAdminListOrganizationsQueryKey(pendingParams) } });

  if (!ready) return <FullLoader label="Entering mission control" />;

  const nav: NavItem[] = [
    { href: "/admin", label: "Overview", icon: Gauge, exact: true },
    { href: "/admin/organizations", label: "Organizations", icon: Building2, badge: pending.data?.length },
    { href: "/admin/users", label: "Users", icon: Users },
    { href: "/admin/ai", label: "AI observability", icon: Activity },
    { href: "/admin/evals", label: "Evals", icon: FlaskConical },
    { href: "/admin/ui", label: "UI editor", icon: LayoutTemplate },
    { href: "/admin/settings", label: "Settings", icon: SlidersHorizontal },
  ];
  const mode = status.data?.mode;

  return (
    <Shell nav={nav} user={user} area="PulseLine admin"
      topRight={mode && <Pill tone={mode === "test" ? "sun" : "mint"} testId="pill-mode"><span className={`h-1.5 w-1.5 rounded-full ${mode === "test" ? "bg-[#f5a623]" : "bg-[#1f8a5b]"}`} />{mode === "test" ? "Test mode — no auth" : "Production"}</Pill>}>
      {children}
    </Shell>
  );
}
