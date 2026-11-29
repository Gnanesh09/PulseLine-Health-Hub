"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { ArrowLeft, GitBranch, Cpu, Wrench, Award, MessageSquare } from "lucide-react";
import { useGetAiRun, getGetAiRunQueryKey } from "@workspace/api-client-react";
import { PageHeader, Panel, Pill, PageSkeleton, ErrorState, ResponsiveTable, statusTone, fmtUsd, fmtMs } from "@/components/org/kit";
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
      <Link href="/admin/ai" className="-ml-2 mb-2 inline-flex h-11 items-center gap-1 rounded-xl px-2 text-[14px] font-medium text-ink-2 hover:text-ink" data-testid="link-back"><ArrowLeft className="h-4 w-4" /> AI observability</Link>
      <PageHeader eyebrow={`Run #${r.id}`} title={r.agent} sub={`${format(new Date(r.createdAt), "d MMM yyyy, HH:mm:ss")}${r.userName ? ` · ${r.userName}` : ""}${r.trigger ? ` · ${r.trigger}` : ""}`}
        actions={<><Pill tone={statusTone(r.status)}>{r.status}</Pill>{r.safetyFlag && <Pill tone="red">{r.safetyFlag}</Pill>}</>} />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[["Model", <span key="m" className="font-mono text-[12px]">{r.model}</span>], ["Fallbacks", r.fallbacks ?? 0], ["Tokens", `${r.inputTokens} / ${r.outputTokens}`], ["Cost", fmtUsd(r.costUsd)], ["Latency", fmtMs(r.latencyMs)], ["Eval", r.evalScore != null ? r.evalScore.toFixed(2) : "—"]].map(([k, v]) => (
          <div key={String(k)} className="min-w-0 rounded-2xl border border-line bg-surface px-3 py-2.5 shadow-card"><div className="text-[12px] text-ink-3">{k}</div><div className="mt-0.5 truncate text-[15px] font-semibold text-ink">{v}</div></div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Input" icon={MessageSquare}><pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-subtle p-3 text-[12px] text-ink">{input ?? r.inputPreview ?? "—"}</pre></Panel>
        <Panel title="Output" icon={MessageSquare}><pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-subtle p-3 text-[12px] text-ink">{output ?? r.outputPreview ?? "—"}</pre></Panel>
      </div>
      <Panel className="mt-4" title="Agent graph" icon={GitBranch} testId="panel-steps">
        {steps.length === 0 ? <p className="text-sm text-ink-3">No steps recorded.</p> : (
          <ol className="relative ml-3 border-l-2 border-line-strong">
            {steps.map((s, i) => (
              <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="relative pb-4 pl-5 last:pb-0">
                <span className={cn("absolute -left-[9px] top-1 h-4 w-4 rounded-full ring-4 ring-surface", s.status === "ok" ? "bg-[#1f8a5b]" : s.status === "error" ? "bg-[#f53b2a]" : "bg-[#d9c7bf]")} />
                <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-ink-3">{s.node}</span><span className="text-sm font-medium">{s.label}</span><Pill tone={statusTone(s.status)}>{s.status}</Pill>{s.model && <span className="font-mono text-[11px] text-ink-3">{s.model}</span>}{s.durationMs != null && <span className="ml-auto text-[12px] tabular-nums text-ink-3">{fmtMs(s.durationMs)}</span>}</div>
                {s.detail && <p className="mt-0.5 text-xs text-ink-3">{s.detail}</p>}
              </motion.li>
            ))}
          </ol>
        )}
      </Panel>
      <section className="mt-4" data-testid="panel-llm-calls">
        <h2 className="mb-3 text-[15px] font-semibold text-ink">LLM calls · {llmCalls.length}</h2>
        <ResponsiveTable
          rows={llmCalls}
          rowKey={(c) => c.id}
          cardTitle={(c) => (
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1"><div className="break-all font-mono text-[13px] text-ink">{c.model}</div><div className="truncate text-[12px] text-ink-3">{c.purpose}</div></div>
              <Pill tone={statusTone(c.status)}>{c.status.replace("_", " ")}</Pill>
            </div>
          )}
          columns={[
            { key: "model", header: "Model", hideOnCard: true, cell: (c) => <span className="font-mono text-[12px]">{c.model}</span> },
            { key: "purpose", header: "Purpose", hideOnCard: true, cell: (c) => <span className="text-[13px] text-ink-2">{c.purpose}</span> },
            { key: "status", header: "Status", hideOnCard: true, cell: (c) => <><Pill tone={statusTone(c.status)}>{c.status.replace("_", " ")}</Pill>{c.error && <div className="max-w-[220px] truncate text-[12px] text-brand-ink">{c.error}</div>}</> },
            { key: "tokens", header: "Tokens", className: "tabular-nums", cell: (c) => <span className="text-[13px]">{c.inputTokens}/{c.outputTokens}</span> },
            { key: "cost", header: "Cost", className: "tabular-nums", cell: (c) => <span className="text-[13px]">{fmtUsd(c.costUsd)}</span> },
            { key: "latency", header: "Latency", className: "tabular-nums", cell: (c) => <span className="text-[13px]">{fmtMs(c.latencyMs)}</span> },
          ]}
        />
      </section>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title={`Tool calls · ${toolCalls.length}`} icon={Wrench}>
          {toolCalls.length === 0 ? <p className="text-sm text-ink-3">No tools called.</p> : toolCalls.map((t, i) => (
            <div key={i} className="mb-2 min-w-0 rounded-xl border border-line p-3 last:mb-0">
              <div className="flex items-center gap-2"><span className="font-mono text-xs font-semibold">{t.tool}</span><Pill tone={statusTone(t.status)} className="ml-auto">{t.status}</Pill></div>
              {t.args && <pre className="mt-1.5 overflow-auto text-[11px] text-ink-3">{JSON.stringify(t.args)}</pre>}
              {t.resultPreview && <p className="mt-1 text-xs">{t.resultPreview}</p>}
            </div>
          ))}
        </Panel>
        <Panel title="Eval scores" icon={Award}>
          {evalEntries.length === 0 ? <p className="text-sm text-ink-3">Not evaluated.</p> : (
            <dl className="grid grid-cols-2 gap-2">{evalEntries.map(([k, v]) => <div key={k} className="min-w-0 rounded-xl bg-subtle p-2.5"><dt className="truncate text-[12px] text-ink-3">{k}</dt><dd className="truncate font-mono text-sm">{typeof v === "number" ? v.toFixed(2) : JSON.stringify(v)}</dd></div>)}</dl>
          )}
        </Panel>
      </div>
    </div>
  );
}
