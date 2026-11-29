"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { LayoutGrid, ScanLine, Stethoscope, Users, BellRing, Clock3, XCircle, Siren, CalendarClock } from "lucide-react";
import {
  useGetMyOrganization,
  useListOrgCareRequests,
  useListOrgAppointments,
  useListOrgEmergencies,
  useGetSystemStatus,
  getGetMyOrganizationQueryKey,
  getListOrgCareRequestsQueryKey,
  getListOrgAppointmentsQueryKey,
  getListOrgEmergenciesQueryKey,
} from "@workspace/api-client-react";
import { EmergencyAlertLayer } from "@/components/org/emergency-alert";
import { useAreaGuard } from "@/lib/auth";
import { Shell, FullLoader, Pill, btn, type NavItem } from "@/components/org/kit";

function OrgShell({ children }: { children: ReactNode }) {
  const { user, ready } = useAreaGuard("org");
  const org = useGetMyOrganization({ query: { enabled: ready, queryKey: getGetMyOrganizationQueryKey() } });
  const reqs = useListOrgCareRequests({ query: { enabled: ready && org.data?.status === "approved", queryKey: getListOrgCareRequestsQueryKey() } });
  const status = useGetSystemStatus();
  const approved = ready && org.data?.status === "approved";
  const appts = useListOrgAppointments({ query: { enabled: approved, queryKey: getListOrgAppointmentsQueryKey(), refetchInterval: 60000 } });
  const sos = useListOrgEmergencies({ scope: "active" }, { query: { enabled: approved, queryKey: getListOrgEmergenciesQueryKey({ scope: "active" }) } });

  if (!ready) return <FullLoader label="Checking your credentials" />;
  if (org.isLoading) return <FullLoader label="Opening your organization" />;

  const pendingReqs = (reqs.data ?? []).filter((r) => r.status === "new").length;
  const pendingAppts = (appts.data ?? []).filter((a) => a.status === "requested").length;
  const pendingSos = (sos.data ?? []).filter((o) => o.status === "pending").length;
  const nav: NavItem[] = [
    { href: "/org", label: "Dashboard", icon: LayoutGrid, exact: true },
    { href: "/org/scan", label: "Scan patient", icon: ScanLine },
    { href: "/org/encounters", label: "Visits", icon: Stethoscope },
    { href: "/org/emergencies", label: "Emergencies", icon: Siren, badge: pendingSos },
    { href: "/org/requests", label: "Care requests", icon: BellRing, badge: pendingReqs },
    { href: "/org/appointments", label: "Appointments", icon: CalendarClock, badge: pendingAppts },
    { href: "/org/staff", label: "Staff", icon: Users },
  ];

  const o = org.data;
  const blocked = o && o.status !== "approved";

  return (
    <Shell
      nav={blocked ? [] : nav}
      user={user}
      area="Organization"
      topRight={
        <>
          {status.data?.mode === "test" && <Pill tone="sun" testId="pill-test-mode">Test mode</Pill>}
          {o && <span className="hidden max-w-[240px] truncate text-[13px] text-ink-3 sm:inline">{o.name}</span>}
        </>
      }
    >
      {blocked ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mx-auto mt-8 max-w-md rounded-2xl border border-line bg-surface p-6 text-center shadow-card sm:p-8" data-testid={`org-status-${o.status}`}>
          <div className={`mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl ${o.status === "pending" ? "bg-warn-soft text-warn" : "bg-brand-soft text-brand-ink"}`}>
            {o.status === "pending" ? <Clock3 className="h-6 w-6" /> : <XCircle className="h-6 w-6" />}
          </div>
          <h1 className="font-domine text-[22px] font-bold text-ink">{o.status === "pending" ? "Awaiting approval" : "Not approved"}</h1>
          <p className="mt-1 text-[14px] text-ink-3">{o.name}</p>
          {o.reviewNote && <p className="mt-4 rounded-xl bg-subtle p-3 text-left text-[14px] text-ink-2">{o.reviewNote}</p>}
          <Link href="/" className={`${btn.ghost} mt-6`}>Back to home</Link>
        </motion.div>
      ) : (
        children
      )}
      <EmergencyAlertLayer enabled={!!approved} />
    </Shell>
  );
}

export default function OrgLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/org/signup")) return <>{children}</>;
  return <OrgShell>{children}</OrgShell>;
}
