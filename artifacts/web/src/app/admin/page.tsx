"use client";

import Link from "next/link";
import { Users, Building2, Clock3, Stethoscope, FileText, Activity, CircleDollarSign, UserCog, CheckCircle2, KeyRound } from "lucide-react";
import { useGetAdminOverview } from "@workspace/api-client-react";
import { PageHeader, Panel, Stat, StatGrid, Pill, PageSkeleton, ErrorState, fmtUsd } from "@/components/org/kit";

export default function AdminOverviewPage() {
  const q = useGetAdminOverview();
  if (q.isLoading) return <PageSkeleton />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;
  const o = q.data;
  const services = o.services ?? [];
  const configured = services.filter((s) => s.configured).length;

  return (
    <div>
      <PageHeader title="Overview"
 sub={<span data-testid="text-mode">{o.mode === "test" ? "Test mode" : "Production"} · {o.careRequests ?? 0} care requests</span>} />
      <StatGrid cols={4}>
        <Stat label="Patients" value={o.patients} icon={Users} testId="stat-patients" />
        <Stat label="Organizations" value={o.organizations} icon={Building2} accent="ink" testId="stat-orgs" />
        <Stat label="Pending approvals" value={o.pendingOrganizations} icon={Clock3} accent="sun" testId="stat-pending" hint={o.pendingOrganizations ? <Link href="/admin/organizations" className="text-brand-ink hover:underline">Review</Link> : "Queue clear"} />
        <Stat label="Staff" value={o.staff} icon={UserCog} accent="ink" testId="stat-staff" />
        <Stat label="Records" value={o.records} icon={FileText} accent="mint" testId="stat-records" />
        <Stat label="Encounters" value={o.encounters} icon={Stethoscope} testId="stat-encounters" />
        <Stat label="AI runs · 24h" value={o.aiRuns24h} icon={Activity} accent="ink" testId="stat-ai-runs" />
        <Stat label="AI cost · 24h" value={fmtUsd(o.aiCost24hUsd)} icon={CircleDollarSign} accent="mint" testId="stat-ai-cost" hint={<Link href="/admin/ai" className="text-brand-ink hover:underline">Observability</Link>} />
      </StatGrid>
      <Panel flush title="Services" action={<span className="text-[13px] text-ink-3">{configured}/{services.length} configured</span>} testId="panel-services">
        {services.length === 0 ? <p className="px-4 py-6 text-[14px] text-ink-3">None reported</p> : (
          <ul className="grid divide-y divide-line md:grid-cols-2 md:divide-y-0">
            {services.map((s) => (
              <li key={s.name} className="flex min-w-0 items-center gap-3 px-4 py-3 md:border-b md:border-line md:odd:border-r" data-testid={`service-${s.name}`}>
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${s.configured ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"}`}>{s.configured ? <CheckCircle2 className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}</span>
                <div className="min-w-0 flex-1"><div className="truncate text-[14px] font-medium text-ink">{s.name}</div><div className="truncate text-[12px] text-ink-3">{s.configured ? s.purpose : s.envVar ? <span className="font-mono">{s.envVar}</span> : s.purpose}</div></div>
                {s.configured ? <Pill tone="mint">on</Pill> : <Pill tone="sun">key not set</Pill>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
