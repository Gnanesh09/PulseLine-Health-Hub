"use client";

import { useState } from "react";
import Link from "next/link";
import { format, formatDistanceToNow } from "date-fns";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar } from "recharts";
import { Activity, CircleDollarSign, Coins, Timer, AlertOctagon, Shuffle, Award, Siren, Cpu, ListTodo, Wrench, ChevronRight } from "lucide-react";
import { useGetAiMetrics, useListAiRuns, useListAiModels, useAdminListAgentTasks, useListAiTools, getAdminListAgentTasksQueryKey, getGetAiMetricsQueryKey, getListAiRunsQueryKey, type MetricBreakdown } from "@workspace/api-client-react";
import { PageHeader, Panel, Stat, StatGrid, Pill, Skel, ErrorState, Empty, ResponsiveTable, TableSkeleton, statusTone, fmtUsd, fmtMs, field } from "@/components/org/kit";
import { cn } from "@/lib/utils";

const tip = { contentStyle: { borderRadius: 12, border: "1px solid #ece9e6", fontSize: 12 } };

function Breakdown({ rows }: { rows: MetricBreakdown[] }) {
  const max = Math.max(1, ...rows.map((r) => r.runs));
  if (!rows.length) return <p className="text-sm text-ink-3">No data yet.</p>;
  return (
    <div className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.key}>
          <div className="flex items-center justify-between gap-2 text-sm"><span className="min-w-0 truncate font-mono text-[12px] text-ink">{r.key}</span><span className="shrink-0 text-[12px] text-ink-3">{r.runs} · {fmtUsd(r.costUsd)}<span className="hidden sm:inline"> · {fmtMs(r.avgLatencyMs)} · {(r.errorRate * 100).toFixed(1)}% err{r.avgEvalScore != null && ` · eval ${r.avgEvalScore.toFixed(2)}`}</span></span></div>
          <div className="mt-1 h-1.5 rounded-full bg-[#f6ece6]"><div className="h-full rounded-full bg-gradient-to-r from-[#f53b2a] to-[#ffc83d]" style={{ width: `${(r.runs / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

export default function AdminAiPage() {
  const [days, setDays] = useState(7);
  const [agent, setAgent] = useState("");
  const [status, setStatus] = useState("");
  const mp = { days };
  const metrics = useGetAiMetrics(mp, { query: { queryKey: getGetAiMetricsQueryKey(mp) } });
  const rp = { agent: agent || undefined, status: status || undefined, limit: 50 };
  const runs = useListAiRuns(rp, { query: { queryKey: getListAiRunsQueryKey(rp), refetchInterval: 15000 } });
  const models = useListAiModels();
  const tasks = useAdminListAgentTasks({ query: { queryKey: getAdminListAgentTasksQueryKey(), refetchInterval: 10000 } });
  const tools = useListAiTools();
  const m = metrics.data;

  return (
    <div>
      <PageHeader title="AI observability"
        actions={<div className="flex rounded-xl bg-subtle p-1" role="tablist">{[1, 7, 30].map((d) => <button key={d} role="tab" aria-selected={days === d} onClick={() => setDays(d)} data-testid={`days-${d}`} className={cn("h-9 min-w-11 rounded-[10px] px-3 text-[14px]", days === d ? "bg-surface font-medium text-ink shadow-card" : "text-ink-3")}>{d}d</button>)}</div>} />

      {metrics.isLoading ? <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skel key={i} className="h-[76px] rounded-2xl" />)}</div>
        : metrics.isError || !m ? <ErrorState onRetry={() => metrics.refetch()} />
        : (
          <>
            <StatGrid cols={4}>
              <Stat i={0} label="Total runs" value={m.totalRuns} icon={Activity} testId="metric-runs" />
              <Stat i={1} label="Cost" value={fmtUsd(m.totalCostUsd)} icon={CircleDollarSign} accent="mint" testId="metric-cost" />
              <Stat i={2} label="Tokens" value={m.totalTokens.toLocaleString("en-IN")} icon={Coins} accent="sun" testId="metric-tokens" />
              <Stat i={3} label="Latency avg / p95" value={<>{fmtMs(m.avgLatencyMs)} <span className="text-[15px] font-normal text-ink-3">/ {fmtMs(m.p95LatencyMs)}</span></>} icon={Timer} accent="ink" testId="metric-latency" />
              <Stat i={4} label="Error rate" value={`${(m.errorRate * 100).toFixed(1)}%`} icon={AlertOctagon} testId="metric-errors" />
              <Stat i={5} label="Fallbacks" value={m.rateLimitFallbacks} icon={Shuffle} accent="sun" testId="metric-fallbacks" />
              <Stat i={6} label="Avg eval" value={m.avgEvalScore != null ? m.avgEvalScore.toFixed(2) : "—"} icon={Award} accent="mint" testId="metric-eval" />
              <Stat i={7} label="Escalations" value={m.emergencyEscalations ?? 0} icon={Siren} testId="metric-escalations" />
            </StatGrid>
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Runs & errors" icon={Activity}>
                <div className="h-56"><ResponsiveContainer><AreaChart data={m.series}>
                  <defs><linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f53b2a" stopOpacity={0.3} /><stop offset="1" stopColor="#f53b2a" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid stroke="#f6ece6" vertical={false} /><XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d) => format(new Date(d), "d MMM")} /><YAxis tick={{ fontSize: 11 }} width={30} /><Tooltip {...tip} />
                  <Area dataKey="runs" stroke="#f53b2a" strokeWidth={2} fill="url(#gr)" /><Area dataKey="errors" stroke="#2a1813" strokeDasharray="4 3" fill="none" />
                </AreaChart></ResponsiveContainer></div>
              </Panel>
              <Panel title="Cost & latency" icon={CircleDollarSign}>
                <div className="h-56"><ResponsiveContainer><BarChart data={m.series}>
                  <CartesianGrid stroke="#f6ece6" vertical={false} /><XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d) => format(new Date(d), "d MMM")} /><YAxis yAxisId="c" tick={{ fontSize: 11 }} width={56} /><YAxis yAxisId="l" orientation="right" tick={{ fontSize: 11 }} width={40} /><Tooltip {...tip} />
                  <Bar yAxisId="c" dataKey="costUsd" fill="#ffc83d" radius={[6, 6, 0, 0]} /><Bar yAxisId="l" dataKey="avgLatencyMs" fill="#f5b8ad" radius={[6, 6, 0, 0]} />
                </BarChart></ResponsiveContainer></div>
              </Panel>
              <Panel title="By agent" icon={Cpu}><Breakdown rows={m.byAgent} /></Panel>
              <Panel title="By model" icon={Cpu}><Breakdown rows={m.byModel} /></Panel>
            </div>
          </>
        )}

      <section className="mt-4" data-testid="panel-runs">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-[15px] font-semibold text-ink">Runs</h2>
          <select aria-label="Agent" value={agent} onChange={(e) => setAgent(e.target.value)} className={`${field} w-auto min-w-0 max-w-[50%] text-[13px] sm:max-w-none`} data-testid="select-agent"><option value="">All agents</option>{(m?.byAgent ?? []).map((a) => <option key={a.key} value={a.key}>{a.key}</option>)}</select>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className={`${field} w-auto text-[13px]`} data-testid="select-status"><option value="">Any status</option><option value="ok">ok</option><option value="degraded">degraded</option><option value="error">error</option></select>
        </div>
        {runs.isLoading ? <TableSkeleton rows={6} /> : (runs.data ?? []).length === 0 ? <Empty title="No runs yet" icon={Activity} /> : (
          <ResponsiveTable
            rows={runs.data ?? []}
            rowKey={(r) => r.id}
            rowHref={(r) => `/admin/ai/runs/${r.id}`}
            rowTestId={(r) => `row-run-${r.id}`}
            cardTitle={(r) => (
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1"><div className="truncate text-[15px] font-medium text-ink">{r.agent}</div><div className="truncate text-[13px] text-ink-3">{r.inputPreview}</div></div>
                <Pill tone={statusTone(r.status)}>{r.status}</Pill>
              </div>
            )}
            columns={[
              { key: "agent", header: "Agent", hideOnCard: true, cell: (r) => <div className="min-w-0"><div className="font-medium text-ink">{r.agent}</div><div className="max-w-[240px] truncate text-[12px] text-ink-3">{r.inputPreview}</div></div> },
              { key: "status", header: "Status", hideOnCard: true, cell: (r) => <span className="inline-flex flex-wrap gap-1"><Pill tone={statusTone(r.status)}>{r.status}</Pill>{!!r.fallbacks && <Pill tone="sun">{r.fallbacks} fb</Pill>}{r.safetyFlag && <Pill tone="red">{r.safetyFlag}</Pill>}</span> },
              { key: "model", header: "Model", hideOnCard: true, cell: (r) => <span className="break-all font-mono text-[12px] text-ink-2">{r.model}</span> },
              { key: "tokens", header: "Tokens", hideOnCard: true, className: "tabular-nums", cell: (r) => <span className="text-[13px] text-ink-2">{r.inputTokens}/{r.outputTokens}</span> },
              { key: "cost", header: "Cost", className: "tabular-nums", cell: (r) => <span className="text-[13px] text-ink-2">{fmtUsd(r.costUsd)}</span> },
              { key: "latency", header: "Latency", hideOnCard: true, className: "tabular-nums", cell: (r) => <span className="text-[13px] text-ink-2">{fmtMs(r.latencyMs)}</span> },
              { key: "eval", header: "Eval", hideOnCard: true, cell: (r) => <span className="text-[13px] text-ink-2">{r.evalScore != null ? r.evalScore.toFixed(2) : "—"}</span> },
              { key: "when", header: "When", className: "whitespace-nowrap", cell: (r) => <span className="text-[13px] text-ink-3">{formatDistanceToNow(new Date(r.createdAt), { addSuffix: true })}</span> },
              { key: "go", header: <span className="sr-only">Open</span>, hideOnCard: true, className: "w-8", cell: () => <ChevronRight className="h-4 w-4 text-ink-3" /> },
            ]}
          />
        )}
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Model pool health" icon={Cpu} testId="panel-models">
          {models.isLoading ? <Skel className="h-40" /> : (
            <div className="space-y-2">
              {(models.data ?? []).map((md) => (
                <div key={md.id} className="flex items-center gap-3 rounded-2xl border border-line p-3" data-testid={`model-health-${md.id}`}>
                  <span className={cn("h-2.5 w-2.5 rounded-full", md.available ? "bg-[#1f8a5b]" : "bg-[#ffc83d] animate-pulse")} />
                  <div className="min-w-0 flex-1"><div className="truncate font-mono text-xs">{md.id}</div>
                    <div className="text-[12px] text-ink-3">{md.tier} · {md.calls24h ?? 0} calls · {md.rateLimited24h ?? 0} limited</div>
                    {md.cooldownUntil && <div className="text-[11px] text-[#8a5a00]">cooldown until {format(new Date(md.cooldownUntil), "HH:mm:ss")}</div>}
                    {md.lastError && <div className="truncate text-[11px] text-[#c4271a]">{md.lastError}</div>}
                  </div>
                  {!md.inPool && <Pill>off pool</Pill>}
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Background agent tasks" icon={ListTodo} testId="panel-tasks">
          {tasks.isLoading ? <Skel className="h-40" /> : (tasks.data ?? []).length === 0 ? <p className="text-sm text-ink-3">Queue is idle.</p> : (
            <ul className="max-h-[360px] space-y-1.5 overflow-y-auto">
              {(tasks.data ?? []).map((t) => (
                <li key={t.id} className="flex min-h-11 min-w-0 flex-wrap items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-subtle/50">
                  <Pill tone={statusTone(t.status)}>{t.status}</Pill>
                  <span className="min-w-0 truncate font-mono text-[12px]">{t.type}</span>
                  {t.refType && <span className="text-xs text-ink-3">{t.refType}#{t.refId}</span>}
                  {t.attempts > 1 && <span className="text-xs text-[#8a5a00]">x{t.attempts}</span>}
                  {t.runId ? <Link href={`/admin/ai/runs/${t.runId}`} className="tap ml-auto rounded-lg text-[13px] font-medium text-brand-ink hover:underline">Run</Link> : <span className="ml-auto text-xs text-ink-3">{formatDistanceToNow(new Date(t.createdAt))}</span>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel className="mt-4" title={`MCP tools · ${tools.data?.length ?? 0}`} icon={Wrench} testId="panel-tools">
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {(tools.data ?? []).map((t) => (
            <details key={t.name} className="rounded-2xl border border-line p-3">
              <summary className="cursor-pointer list-none rounded-lg">
                <div className="flex min-w-0 items-center gap-2"><span className="min-w-0 truncate font-mono text-[12px] font-semibold">{t.name}</span><Pill tone={t.audience === "doctor" ? "sky" : t.audience === "system" ? "plum" : "red"} className="ml-auto">{t.audience}</Pill>{t.requiresApproval && <Pill tone="sun">approval</Pill>}</div>
                <p className="mt-1 line-clamp-2 text-[12px] text-ink-3">{t.description}</p>
              </summary>
              <pre className="mt-2 max-h-48 overflow-auto rounded-xl bg-ink p-2 text-[11px] text-white/90">{JSON.stringify(t.inputSchema, null, 2)}</pre>
            </details>
          ))}
        </div>
      </Panel>
    </div>
  );
}
