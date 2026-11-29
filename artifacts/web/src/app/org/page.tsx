"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { formatDistanceToNow } from "date-fns";
import { ScanLine, Stethoscope, CalendarDays, CheckCheck, BellRing, Users, ArrowUpRight, AlertTriangle } from "lucide-react";
import { useGetOrgDashboard, useGetSession } from "@workspace/api-client-react";
import { PageHeader, Panel, Stat, Pill, Empty, PageSkeleton, ErrorState, PulseTrace, btn, statusTone, urgencyTone } from "@/components/org/kit";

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
      <PageHeader eyebrow={d.organization.name} title={<>{greet}, {first}</>} sub={`${d.openEncounters} open visits on the line. ${d.pendingCareRequests} care requests waiting.`}
        actions={<Link href="/org/scan" className={btn.primary} data-testid="button-scan-cta"><ScanLine className="h-4 w-4" /> Scan patient</Link>} />

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative mb-6 overflow-hidden rounded-[24px] bg-[#f53b2a] p-6 text-white sm:p-8">
        <div className="absolute -right-10 -top-16 h-56 w-56 rounded-full bg-[#ffc83d]/30 blur-2xl" />
        <div className="relative grid gap-6 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <div className="font-homemade_apple text-[#ffe08a]">next patient?</div>
            <h2 className="mt-2 font-domine text-2xl font-bold sm:text-3xl">Scan their PulseLine QR — the brief is ready before they sit down.</h2>
          </div>
          <Link href="/org/scan" className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-[#c4271a] transition active:scale-95" data-testid="button-hero-scan">Open scanner <ArrowUpRight className="h-4 w-4" /></Link>
        </div>
        <PulseTrace className="relative mt-6 h-10 text-white/60" />
      </motion.div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat i={0} label="Open visits" value={d.openEncounters} icon={Stethoscope} testId="stat-open" />
        <Stat i={1} label="Today" value={d.todayEncounters} icon={CalendarDays} accent="sun" testId="stat-today" />
        <Stat i={2} label="Closed this week" value={d.closedThisWeek} icon={CheckCheck} accent="mint" testId="stat-closed" />
        <Stat i={3} label="Care requests" value={d.pendingCareRequests} icon={BellRing} testId="stat-requests" />
        <Stat i={4} label="Staff" value={d.staffCount} icon={Users} accent="ink" testId="stat-staff" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Panel title="Recent visits" icon={Stethoscope} action={<Link href="/org/encounters" className="text-xs font-medium text-[#f53b2a] hover:underline">All visits</Link>}>
          {d.recentEncounters.length === 0 ? (
            <Empty title="No visits yet" sub="Scan your first patient to open a visit workspace." icon={ScanLine} />
          ) : (
            <ul className="divide-y divide-[#f4e8e1]">
              {d.recentEncounters.map((e, i) => (
                <motion.li key={e.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}>
                  <Link href={`/org/encounters/${e.id}`} className="flex items-center gap-3 py-3 hover:bg-[#fffaf7] -mx-2 px-2 rounded-xl" data-testid={`row-encounter-${e.id}`}>
                    <div className="grid h-10 w-10 place-items-center rounded-full bg-[#fff0ea] font-semibold text-[#c4271a]">{e.patientName[0]}</div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{e.patientName}</div>
                      <div className="truncate text-xs text-muted-foreground">{e.reason ?? "General visit"} · {e.doctorName ?? "Unassigned"}</div>
                    </div>
                    <div className="text-right">
                      <Pill tone={statusTone(e.status)}>{e.status}</Pill>
                      <div className="mt-1 text-[11px] text-muted-foreground">{formatDistanceToNow(new Date(e.openedAt), { addSuffix: true })}</div>
                    </div>
                  </Link>
                </motion.li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Urgent care requests" icon={AlertTriangle} tone="rose" action={<Link href="/org/requests" className="text-xs font-medium text-[#f53b2a] hover:underline">Inbox</Link>}>
          {(d.urgentCareRequests ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nothing urgent. The line is calm.</p>
          ) : (
            <ul className="space-y-3">
              {(d.urgentCareRequests ?? []).map((r) => (
                <li key={r.id} className="rounded-2xl bg-white p-3 ring-1 ring-[#ffd6cf]" data-testid={`urgent-${r.id}`}>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{r.patientName}</span>
                    <Pill tone={urgencyTone(r.triage?.urgency)} className="ml-auto">{r.triage?.urgency ?? "untriaged"}</Pill>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{r.aiBrief ?? r.message}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
