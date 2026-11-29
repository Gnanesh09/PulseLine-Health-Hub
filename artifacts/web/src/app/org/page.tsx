"use client";

import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { ScanLine, Stethoscope, CalendarDays, CheckCheck, BellRing, Users, AlertTriangle } from "lucide-react";
import { useGetOrgDashboard, useGetSession } from "@workspace/api-client-react";
import { PageHeader, Panel, PanelLink, Stat, StatGrid, Pill, Empty, PageSkeleton, ErrorState, btn, statusTone, urgencyTone } from "@/components/org/kit";

export default function OrgDashboardPage() {
  const dash = useGetOrgDashboard();
  const session = useGetSession();
  if (dash.isLoading) return <PageSkeleton />;
  if (dash.isError || !dash.data) return <ErrorState onRetry={() => dash.refetch()} />;
  const d = dash.data;
  const first = session.data?.user?.name?.split(" ").slice(0, 2).join(" ");
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div>
      <PageHeader eyebrow={d.organization.name} title={<>{greet}, {first}</>}
        actions={<Link href="/org/scan" className={btn.primary} data-testid="button-scan-cta"><ScanLine className="h-4 w-4" /> Scan patient</Link>} />

      <StatGrid cols={5}>
        <Stat label="Open visits" value={d.openEncounters} icon={Stethoscope} testId="stat-open" />
        <Stat label="Today" value={d.todayEncounters} icon={CalendarDays} accent="sun" testId="stat-today" />
        <Stat label="Closed this week" value={d.closedThisWeek} icon={CheckCheck} accent="mint" testId="stat-closed" />
        <Stat label="Care requests" value={d.pendingCareRequests} icon={BellRing} testId="stat-requests" />
        <Stat label="Staff" value={d.staffCount} icon={Users} accent="ink" testId="stat-staff" />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Panel flush title="Recent visits" action={<PanelLink href="/org/encounters">All visits</PanelLink>}>
          {d.recentEncounters.length === 0 ? (
            <div className="p-4"><Empty title="No visits yet" icon={ScanLine} action={<Link href="/org/scan" className={btn.primary}>Scan patient</Link>} /></div>
          ) : (
            <ul className="divide-y divide-line">
              {d.recentEncounters.map((e) => (
                <li key={e.id}>
                  <Link href={`/org/encounters/${e.id}`} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5 hover:bg-subtle/50" data-testid={`row-encounter-${e.id}`}>
                    <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-soft text-[14px] font-semibold text-brand-ink">{e.patientName[0]}</div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-medium text-ink">{e.patientName}</div>
                      <div className="truncate text-[13px] text-ink-3">{e.reason || "General visit"} · {e.doctorName || "Unassigned"}</div>
                    </div>
                    <div className="shrink-0 text-right">
                      <Pill tone={statusTone(e.status)}>{e.status}</Pill>
                      <div className="mt-0.5 text-[12px] text-ink-3">{formatDistanceToNow(new Date(e.openedAt), { addSuffix: true })}</div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel flush title="Urgent requests" icon={AlertTriangle} action={<PanelLink href="/org/requests">Inbox</PanelLink>}>
          {(d.urgentCareRequests ?? []).length === 0 ? (
            <p className="px-4 py-8 text-center text-[14px] text-ink-3">Nothing urgent</p>
          ) : (
            <ul className="divide-y divide-line">
              {(d.urgentCareRequests ?? []).map((r) => (
                <li key={r.id}>
                  <Link href="/org/requests" className="block px-4 py-3 hover:bg-subtle/50" data-testid={`urgent-${r.id}`}>
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[14px] font-medium text-ink">{r.patientName}</span>
                      <Pill tone={urgencyTone(r.triage?.urgency)} className="ml-auto">{(r.triage?.urgency ?? "untriaged").replace("_", " ")}</Pill>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[13px] text-ink-3">{r.aiBrief ?? r.message}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
