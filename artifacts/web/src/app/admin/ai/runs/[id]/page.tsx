"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { ArrowLeft, GitBranch, Cpu, Wrench, Award, MessageSquare } from "lucide-react";
import { useGetAiRun, getGetAiRunQueryKey } from "@workspace/api-client-react";
import { PageHeader, Panel, Pill, PageSkeleton, ErrorState, statusTone, fmtUsd, fmtMs } from "@/components/org/kit";
import { cn } from "@/lib/utils";

export default function AiRunPage() {
  const { id: raw } = useParams<{ id: string }>();
  const id = Number(raw);
  const q = useGetAiRun(id, { query: { enabled: !!id, queryKey: getGetAiRunQueryKey(id) } });
  if (q.isLoading) return <PageSkeleton />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;
  const { run: r, input, output, steps, llmCalls, toolCalls, evals } = q.data;
  const evalEntries = Object.entries(evals ?? {});

  return (
    <div>
      <Link href="/admin/ai" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Observability</Link>
      <PageHeader eyebrow={`Run #${r.id}`} title={r.agent} sub={`${format(new Date(r.createdAt), "d MMM yyyy, HH:mm:ss")}${r.userName ? ` · ${r.userName}` : ""}${r.trigger ? ` · ${r.trigger}` : ""}`}
        actions={<><Pill tone={statusTone(r.status)}>{r.status}</Pill>{r.safetyFlag && <Pill tone="red">{r.safetyFlag}</Pill>}</>} />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-6">
        {[["Model", <span key="m" className="font-mono text-xs">{r.model}</span>], ["Fallbacks", r.fallbacks ?? 0], ["Tokens", `${r.inputTokens} / ${r.outputTokens}`], ["Cost", fmtUsd(r.costUsd)], ["Latency", fmtMs(r.latencyMs)], ["Eval", r.evalScore != null ? r.evalScore.toFixed(2) : "—"]].map(([k, v]) => (
          <div key={String(k)} className="rounded-2xl border border-[#f1e3da] bg-white p-3"><div className="text-[11px] text-muted-foreground">{k}</div><div className="mt-0.5 truncate font-semibold">{v}</div></div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Input" icon={MessageSquare}><pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-[#fbf5f1] p-3 text-xs">{input ?? r.inputPreview ?? "—"}</pre></Panel>
        <Panel title="Output" icon={MessageSquare}><pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-[#fffaf0] p-3 text-xs">{output ?? r.outputPreview ?? "—"}</pre></Panel>
      </div>
      <Panel className="mt-5" title="Agent graph" icon={GitBranch} testId="panel-steps">
        {steps.length === 0 ? <p className="text-sm text-muted-foreground">No steps recorded.</p> : (
          <ol className="relative ml-3 border-l-2 border-[#ffd9cf]">
            {steps.map((s, i) => (
              <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="relative pb-4 pl-5 last:pb-0">
                <span className={cn("absolute -left-[9px] top-1 h-4 w-4 rounded-full ring-4 ring-white", s.status === "ok" ? "bg-[#1f8a5b]" : s.status === "error" ? "bg-[#f53b2a]" : "bg-[#d9c7bf]")} />
                <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-muted-foreground">{s.node}</span><span className="text-sm font-medium">{s.label}</span><Pill tone={statusTone(s.status)}>{s.status}</Pill>{s.model && <span className="font-mono text-[11px] text-muted-foreground">{s.model}</span>}{s.durationMs != null && <span className="ml-auto text-xs tabular-nums text-muted-foreground">{fmtMs(s.durationMs)}</span>}</div>
                {s.detail && <p className="mt-0.5 text-xs text-muted-foreground">{s.detail}</p>}
              </motion.li>
            ))}
          </ol>
        )}
      </Panel>
      <Panel className="mt-5" title={`LLM calls · ${llmCalls.length}`} icon={Cpu} testId="panel-llm-calls">
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground"><tr><th className="px-5 py-2">Model</th><th className="px-3">Purpose</th><th className="px-3">Status</th><th className="px-3">Tokens</th><th className="px-3">Cost</th><th className="px-3">Latency</th></tr></thead>
            <tbody>
              {llmCalls.map((c) => (
                <tr key={c.id} className={cn("border-t border-[#f6ece6]", c.status === "rate_limited" && "bg-[#fffaf0]")}>
                  <td className="px-5 py-2 font-mono text-xs">{c.model}</td><td className="px-3 text-xs">{c.purpose}</td>
                  <td className="px-3"><Pill tone={statusTone(c.status)}>{c.status.replace("_", " ")}</Pill>{c.error && <div className="max-w-[220px] truncate text-[11px] text-[#c4271a]">{c.error}</div>}</td>
                  <td className="px-3 text-xs tabular-nums">{c.inputTokens}/{c.outputTokens}</td><td className="px-3 text-xs tabular-nums">{fmtUsd(c.costUsd)}</td><td className="px-3 text-xs tabular-nums">{fmtMs(c.latencyMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title={`Tool calls · ${toolCalls.length}`} icon={Wrench}>
          {toolCalls.length === 0 ? <p className="text-sm text-muted-foreground">No tools called.</p> : toolCalls.map((t, i) => (
            <div key={i} className="mb-2 rounded-xl border border-[#f4e8e1] p-3">
              <div className="flex items-center gap-2"><span className="font-mono text-xs font-semibold">{t.tool}</span><Pill tone={statusTone(t.status)} className="ml-auto">{t.status}</Pill></div>
              {t.args && <pre className="mt-1.5 overflow-auto text-[10px] text-muted-foreground">{JSON.stringify(t.args)}</pre>}
              {t.resultPreview && <p className="mt-1 text-xs">{t.resultPreview}</p>}
            </div>
          ))}
        </Panel>
        <Panel title="Eval scores" icon={Award}>
          {evalEntries.length === 0 ? <p className="text-sm text-muted-foreground">Not evaluated.</p> : (
            <dl className="grid grid-cols-2 gap-2">{evalEntries.map(([k, v]) => <div key={k} className="rounded-xl bg-[#fbf5f1] p-2.5"><dt className="text-[11px] text-muted-foreground">{k}</dt><dd className="font-mono text-sm">{typeof v === "number" ? v.toFixed(2) : JSON.stringify(v)}</dd></div>)}</dl>
          )}
        </Panel>
      </div>
    </div>
  );
}
