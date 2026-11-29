"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Users, Building2, Clock3, Stethoscope, FileText, BellRing, Activity, CircleDollarSign, UserCog, CheckCircle2, KeyRound, ArrowUpRight } from "lucide-react";
import { useGetAdminOverview } from "@workspace/api-client-react";
import { PageHeader, Panel, Stat, Pill, PageSkeleton, ErrorState, PulseTrace, fmtUsd } from "@/components/org/kit";

export default function AdminOverviewPage() {
  const q = useGetAdminOverview();
  if (q.isLoading) return <PageSkeleton />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;
  const o = q.data;
  const services = o.services ?? [];
  const configured = services.filter((s) => s.configured).length;

  return (
    <div>
      <PageHeader eyebrow="Mission control" title="The whole line, at a glance" sub="Patients, partners and the AI that connects them." />
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-6 grid gap-4 rounded-[24px] bg-[#2a1813] p-6 text-white md:grid-cols-[1fr_auto_auto]">
        <div>
          <div className="text-xs uppercase tracking-[0.18em] text-white/50">Mode</div>
          <div className="mt-1 flex items-center gap-2 font-domine text-2xl font-bold" data-testid="text-mode">
            <span className={`h-2.5 w-2.5 rounded-full ${o.mode === "test" ? "bg-[#ffc83d]" : "bg-[#4ade80]"}`} />{o.mode === "test" ? "Test — open access" : "Production — full auth"}
          </div>
          <PulseTrace className="mt-3 h-8 max-w-sm text-[#f53b2a]" />
        </div>
        <div className="rounded-2xl bg-white/5 px-5 py-4">
          <div className="text-xs text-white/50">AI runs · 24h</div>
          <div className="font-domine text-3xl font-bold" data-testid="stat-ai-runs">{o.aiRuns24h}</div>
        </div>
        <div className="rounded-2xl bg-white/5 px-5 py-4">
          <div className="text-xs text-white/50">AI cost · 24h</div>
          <div className="font-domine text-3xl font-bold text-[#ffc83d]" data-testid="stat-ai-cost">{fmtUsd(o.aiCost24hUsd)}</div>
        </div>
      </motion.div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat i={0} label="Patients" value={o.patients} icon={Users} testId="stat-patients" />
        <Stat i={1} label="Organizations" value={o.organizations} icon={Building2} accent="ink" testId="stat-orgs" />
        <Stat i={2} label="Pending approvals" value={o.pendingOrganizations} icon={Clock3} accent="sun" testId="stat-pending" hint={o.pendingOrganizations ? <Link href="/admin/organizations" className="text-[#f53b2a] hover:underline">Review queue</Link> : "Queue clear"} />
        <Stat i={3} label="Staff" value={o.staff} icon={UserCog} accent="ink" testId="stat-staff" />
        <Stat i={4} label="Records" value={o.records} icon={FileText} accent="mint" testId="stat-records" />
        <Stat i={5} label="Encounters" value={o.encounters} icon={Stethoscope} testId="stat-encounters" />
        <Stat i={6} label="Care requests" value={o.careRequests} icon={BellRing} accent="sun" testId="stat-care" />
        <Stat i={7} label="AI spend · 24h" value={fmtUsd(o.aiCost24hUsd)} icon={CircleDollarSign} accent="mint" hint={<Link href="/admin/ai" className="inline-flex items-center gap-0.5 text-[#f53b2a] hover:underline">Observability <ArrowUpRight className="h-3 w-3" /></Link>} />
      </div>
      <Panel className="mt-6" title={`External services · ${configured}/${services.length} configured`} icon={Activity} testId="panel-services">
        {services.length === 0 ? <p className="text-sm text-muted-foreground">No services reported.</p> : (
          <div className="grid gap-2 md:grid-cols-2">
            {services.map((s) => (
              <div key={s.name} className="flex items-center gap-3 rounded-2xl border border-[#f4e8e1] p-3" data-testid={`service-${s.name}`}>
                <span className={`grid h-9 w-9 place-items-center rounded-xl ${s.configured ? "bg-[#def4e9] text-[#17704a]" : "bg-[#fff4d6] text-[#8a5a00]"}`}>{s.configured ? <CheckCircle2 className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}</span>
                <div className="min-w-0 flex-1"><div className="text-sm font-medium">{s.name}</div><div className="truncate text-xs text-muted-foreground">{s.purpose}</div></div>
                {s.configured ? <Pill tone="mint">configured</Pill> : <Pill tone="sun">key not set{s.envVar && <span className="font-mono"> · {s.envVar}</span>}</Pill>}
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
