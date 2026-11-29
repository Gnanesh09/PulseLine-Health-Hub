"use client";

import { useState } from "react";
import Link from "next/link";
import { format, formatDistanceToNow } from "date-fns";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar } from "recharts";
import { Activity, CircleDollarSign, Coins, Timer, AlertOctagon, Shuffle, Award, Siren, Cpu, ListTodo, Wrench, ChevronRight } from "lucide-react";
import { useGetAiMetrics, useListAiRuns, useListAiModels, useAdminListAgentTasks, useListAiTools, getAdminListAgentTasksQueryKey, getGetAiMetricsQueryKey, getListAiRunsQueryKey, type MetricBreakdown } from "@workspace/api-client-react";
import { PageHeader, Panel, Stat, Pill, Skel, ErrorState, Empty, statusTone, fmtUsd, fmtMs, field } from "@/components/org/kit";
import { cn } from "@/lib/utils";

const tip = { contentStyle: { borderRadius: 12, border: "1px solid #f1e3da", fontSize: 12 } };

function Breakdown({ rows }: { rows: MetricBreakdown[] }) {
  const max = Math.max(1, ...rows.map((r) => r.runs));
  if (!rows.length) return <p className="text-sm text-muted-foreground">No data yet.</p>;
  return (
    <div className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.key}>
          <div className="flex items-center justify-between text-sm"><span className="truncate font-mono text-xs">{r.key}</span><span className="text-xs text-muted-foreground">{r.runs} · {fmtUsd(r.costUsd)} · {fmtMs(r.avgLatencyMs)} · {(r.errorRate * 100).toFixed(1)}% err{r.avgEvalScore != null && ` · eval ${r.avgEvalScore.toFixed(2)}`}</span></div>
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
      <PageHeader eyebrow="Observability" title="AI mission control" sub="Every agent run, LLM call, fallback and eval — traced."
        actions={<div className="inline-flex gap-1 rounded-full bg-[#fbf1eb] p-1">{[1, 7, 30].map((d) => <button key={d} onClick={() => setDays(d)} data-testid={`days-${d}`} className={cn("rounded-full px-3 py-1 text-sm", days === d ? "bg-white font-medium text-[#c4271a] shadow-sm" : "text-muted-foreground")}>{d}d</button>)}</div>} />

      {metrics.isLoading ? <div className="grid grid-cols-2 gap-4 md:grid-cols-5">{Array.from({ length: 10 }).map((_, i) => <Skel key={i} className="h-28" />)}</div>
        : metrics.isError || !m ? <ErrorState onRetry={() => metrics.refetch()} />
        : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              <Stat i={0} label="Total runs" value={m.totalRuns} icon={Activity} testId="metric-runs" />
              <Stat i={1} label="Cost" value={fmtUsd(m.totalCostUsd)} icon={CircleDollarSign} accent="mint" testId="metric-cost" />
              <Stat i={2} label="Tokens" value={m.totalTokens.toLocaleString("en-IN")} icon={Coins} accent="sun" testId="metric-tokens" />
              <Stat i={3} label="Latency avg / p95" value={<span className="text-2xl">{fmtMs(m.avgLatencyMs)} <span className="text-base text-muted-foreground">/ {fmtMs(m.p95LatencyMs)}</span></span>} icon={Timer} accent="ink" testId="metric-latency" />
              <Stat i={4} label="Error rate" value={`${(m.errorRate * 100).toFixed(1)}%`} icon={AlertOctagon} testId="metric-errors" />
              <Stat i={5} label="Rate-limit fallbacks" value={m.rateLimitFallbacks} icon={Shuffle} accent="sun" testId="metric-fallbacks" />
              <Stat i={6} label="Avg eval score" value={m.avgEvalScore != null ? m.avgEvalScore.toFixed(2) : "—"} icon={Award} accent="mint" testId="metric-eval" />
              <Stat i={7} label="Emergency escalations" value={m.emergencyEscalations ?? 0} icon={Siren} testId="metric-escalations" />
            </div>
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <Panel title="Runs & errors" icon={Activity}>
                <div className="h-56"><ResponsiveContainer><AreaChart data={m.series}>
                  <defs><linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f53b2a" stopOpacity={0.3} /><stop offset="1" stopColor="#f53b2a" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid stroke="#f6ece6" vertical={false} /><XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d) => format(new Date(d), "d MMM")} /><YAxis tick={{ fontSize: 11 }} width={30} /><Tooltip {...tip} />
                  <Area dataKey="runs" stroke="#f53b2a" strokeWidth={2} fill="url(#gr)" /><Area dataKey="errors" stroke="#2a1813" strokeDasharray="4 3" fill="none" />
                </AreaChart></ResponsiveContainer></div>
              </Panel>
              <Panel title="Cost & latency" icon={CircleDollarSign}>
                <div className="h-56"><ResponsiveContainer><BarChart data={m.series}>
                  <CartesianGrid stroke="#f6ece6" vertical={false} /><XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d) => format(new Date(d), "d MMM")} /><YAxis yAxisId="c" tick={{ fontSize: 11 }} width={44} /><YAxis yAxisId="l" orientation="right" tick={{ fontSize: 11 }} width={40} /><Tooltip {...tip} />
                  <Bar yAxisId="c" dataKey="costUsd" fill="#ffc83d" radius={[6, 6, 0, 0]} /><Bar yAxisId="l" dataKey="avgLatencyMs" fill="#f5b8ad" radius={[6, 6, 0, 0]} />
                </BarChart></ResponsiveContainer></div>
              </Panel>
              <Panel title="By agent" icon={Cpu}><Breakdown rows={m.byAgent} /></Panel>
              <Panel title="By model" icon={Cpu}><Breakdown rows={m.byModel} /></Panel>
            </div>
          </>
        )}

      <Panel className="mt-5" title="Runs" icon={Activity} testId="panel-runs"
        action={<div className="flex gap-2">
          <select value={agent} onChange={(e) => setAgent(e.target.value)} className={`${field} py-1 text-xs`} data-testid="select-agent"><option value="">All agents</option>{(m?.byAgent ?? []).map((a) => <option key={a.key} value={a.key}>{a.key}</option>)}</select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${field} py-1 text-xs`} data-testid="select-status"><option value="">Any status</option><option value="ok">ok</option><option value="degraded">degraded</option><option value="error">error</option></select>
        </div>}>
        {runs.isLoading ? <Skel className="h-64" /> : (runs.data ?? []).length === 0 ? <Empty title="No runs yet" sub="Runs appear as soon as anyone talks to PulseLine AI." icon={Activity} /> : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground"><tr className="border-b border-[#f6ece6]"><th className="px-5 py-2">Agent</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Model</th><th className="px-3 py-2">Tokens</th><th className="px-3 py-2">Cost</th><th className="px-3 py-2">Latency</th><th className="px-3 py-2">Eval</th><th className="px-3 py-2">When</th><th /></tr></thead>
              <tbody>
                {(runs.data ?? []).map((r) => (
                  <tr key={r.id} className="border-b border-[#f6ece6] hover:bg-[#fffaf7]" data-testid={`row-run-${r.id}`}>
                    <td className="px-5 py-2.5"><Link href={`/admin/ai/runs/${r.id}`} className="font-medium hover:text-[#f53b2a]">{r.agent}</Link><div className="max-w-[240px] truncate text-xs text-muted-foreground">{r.inputPreview}</div></td>
                    <td className="px-3"><Pill tone={statusTone(r.status)}>{r.status}</Pill>{!!r.fallbacks && <Pill tone="sun" className="ml-1">{r.fallbacks} fb</Pill>}{r.safetyFlag && <Pill tone="red" className="ml-1">{r.safetyFlag}</Pill>}</td>
                    <td className="px-3 font-mono text-xs">{r.model}</td>
                    <td className="px-3 tabular-nums text-xs">{r.inputTokens}/{r.outputTokens}</td>
                    <td className="px-3 tabular-nums text-xs">{fmtUsd(r.costUsd)}</td>
                    <td className="px-3 tabular-nums text-xs">{fmtMs(r.latencyMs)}</td>
                    <td className="px-3 text-xs">{r.evalScore != null ? r.evalScore.toFixed(2) : "—"}</td>
                    <td className="px-3 text-xs text-muted-foreground">{formatDistanceToNow(new Date(r.createdAt), { addSuffix: true })}</td>
                    <td className="pr-4"><Link href={`/admin/ai/runs/${r.id}`} aria-label="Open"><ChevronRight className="h-4 w-4 text-muted-foreground" /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Model pool health" icon={Cpu} testId="panel-models">
          {models.isLoading ? <Skel className="h-40" /> : (
            <div className="space-y-2">
              {(models.data ?? []).map((md) => (
                <div key={md.id} className="flex items-center gap-3 rounded-2xl border border-[#f4e8e1] p-3" data-testid={`model-health-${md.id}`}>
                  <span className={cn("h-2.5 w-2.5 rounded-full", md.available ? "bg-[#1f8a5b]" : "bg-[#ffc83d] animate-pulse")} />
                  <div className="min-w-0 flex-1"><div className="truncate font-mono text-xs">{md.id}</div>
                    <div className="text-[11px] text-muted-foreground">{md.tier} · {md.calls24h ?? 0} calls · {md.rateLimited24h ?? 0} rate-limited · ${md.inputPricePerM ?? 0}/${md.outputPricePerM ?? 0} per M</div>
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
          {tasks.isLoading ? <Skel className="h-40" /> : (tasks.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Queue is idle.</p> : (
            <ul className="max-h-[360px] space-y-1.5 overflow-y-auto">
              {(tasks.data ?? []).map((t) => (
                <li key={t.id} className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-[#fffaf7]">
                  <Pill tone={statusTone(t.status)}>{t.status}</Pill>
                  <span className="font-mono text-xs">{t.type}</span>
                  {t.refType && <span className="text-xs text-muted-foreground">{t.refType}#{t.refId}</span>}
                  {t.attempts > 1 && <span className="text-xs text-[#8a5a00]">x{t.attempts}</span>}
                  {t.runId ? <Link href={`/admin/ai/runs/${t.runId}`} className="ml-auto text-xs text-[#f53b2a] hover:underline">run</Link> : <span className="ml-auto text-xs text-muted-foreground">{formatDistanceToNow(new Date(t.createdAt))}</span>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel className="mt-5" title={`MCP tools registry · ${tools.data?.length ?? 0}`} icon={Wrench} testId="panel-tools">
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {(tools.data ?? []).map((t) => (
            <details key={t.name} className="rounded-2xl border border-[#f4e8e1] p-3">
              <summary className="cursor-pointer list-none">
                <div className="flex items-center gap-2"><span className="font-mono text-xs font-semibold">{t.name}</span><Pill tone={t.audience === "doctor" ? "sky" : t.audience === "system" ? "plum" : "red"} className="ml-auto">{t.audience}</Pill>{t.requiresApproval && <Pill tone="sun">approval</Pill>}</div>
                <p className="mt-1 text-xs text-muted-foreground">{t.description}</p>
              </summary>
              <pre className="mt-2 max-h-48 overflow-auto rounded-xl bg-[#2a1813] p-2 text-[10px] text-[#ffe9d6]">{JSON.stringify(t.inputSchema, null, 2)}</pre>
            </details>
          ))}
        </div>
      </Panel>
    </div>
  );
}
