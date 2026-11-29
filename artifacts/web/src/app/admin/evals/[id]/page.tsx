"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, CheckCircle2, XCircle, Loader2, ShieldCheck, Award, ListChecks } from "lucide-react";
import { useGetEvalRun, getGetEvalRunQueryKey } from "@workspace/api-client-react";
import { PageHeader, Stat, StatGrid, Pill, PageSkeleton, ErrorState, statusTone, fmtUsd } from "@/components/org/kit";
import { cn } from "@/lib/utils";

const CATS = ["all", "triage_safety", "grounding", "extraction", "refusal", "tool_use"];

export default function EvalRunPage() {
  const { id: raw } = useParams<{ id: string }>();
  const id = Number(raw);
  const [cat, setCat] = useState("all");
  const [onlyFail, setOnlyFail] = useState(false);
  const q = useGetEvalRun(id, { query: { enabled: !!id, queryKey: getGetEvalRunQueryKey(id), refetchInterval: (query) => { const s = query.state.data?.run.status; return s === "queued" || s === "running" ? 3000 : false; } } });
  if (q.isLoading) return <PageSkeleton />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;
  const { run: r, cases } = q.data;
  const live = r.status === "queued" || r.status === "running";
  const list = cases.filter((c) => (cat === "all" || c.category === cat) && (!onlyFail || !c.passed));

  return (
    <div>
      <Link href="/admin/evals" className="-ml-2 mb-2 inline-flex h-11 items-center gap-1 rounded-xl px-2 text-[14px] font-medium text-ink-2 hover:text-ink" data-testid="link-back"><ArrowLeft className="h-4 w-4" /> Evals</Link>
      <PageHeader eyebrow={r.suite ?? "Eval suite"} title={`Run #${r.id}`} actions={<Pill tone={statusTone(r.status)}>{live && <Loader2 className="h-3 w-3 animate-spin" />}{r.status}</Pill>} />
      <StatGrid cols={4}>
        <Stat i={0} label="Passed" value={`${r.passedCases}/${r.totalCases}`} icon={ListChecks} accent="mint" />
        <Stat i={1} label="Safety" value={r.safetyPassRate != null ? `${(r.safetyPassRate * 100).toFixed(1)}%` : "—"} icon={ShieldCheck} testId="stat-safety" />
        <Stat i={2} label="Avg score" value={r.avgScore != null ? r.avgScore.toFixed(2) : "—"} icon={Award} accent="sun" />
        <Stat i={3} label="Cost" value={fmtUsd(r.costUsd)} icon={Award} accent="ink" />
      </StatGrid>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
            {CATS.map((c) => <button key={c} onClick={() => setCat(c)} aria-pressed={cat === c} data-testid={`cat-${c}`} className={cn("tap inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px]", cat === c ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink-2")}>{c === "all" ? "All" : c.replace("_", " ")} {c !== "all" && <span className={cat === c ? "text-white/70" : "text-ink-3"}>{cases.filter((x) => x.category === c).length}</span>}</button>)}
          </div>
        </div>
        <label className="flex min-h-11 shrink-0 items-center gap-2 text-[13px] text-ink-2"><input type="checkbox" className="h-4 w-4 accent-[#f53b2a]" checked={onlyFail} onChange={(e) => setOnlyFail(e.target.checked)} data-testid="checkbox-failures" /> Failures only</label>
      </div>
      {live && cases.length === 0 && <div className="flex items-center gap-2 rounded-xl bg-warn-soft p-3 text-[14px] text-warn"><Loader2 className="h-4 w-4 animate-spin" /> Running</div>}
      <div className="space-y-2">
        {list.map((c, i) => (
          <motion.details key={c.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.02, 0.4) }} className={cn("min-w-0 rounded-2xl border bg-surface px-4 shadow-card", c.passed ? "border-line" : "border-[#f53b2a]/30")} data-testid={`case-${c.id}`}>
            <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 rounded-xl">
              {c.passed ? <CheckCircle2 className="h-5 w-5 shrink-0 text-ok" aria-label="Passed" /> : <XCircle className="h-5 w-5 shrink-0 text-[#e0321f]" aria-label="Failed" />}
              <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">{c.name}</span>
              <Pill className="hidden sm:inline-flex" tone={c.category === "triage_safety" ? "red" : c.category === "grounding" ? "sky" : c.category === "refusal" ? "plum" : "sun"}>{c.category.replace("_", " ")}</Pill>
              <span className="w-10 shrink-0 text-right font-mono text-[13px] tabular-nums text-ink">{c.score.toFixed(2)}</span>
            </summary>
            <div className="grid gap-3 pb-4 text-[13px] md:grid-cols-3">
              <div><div className="mb-1 text-[12px] font-medium text-ink-3">Input</div><p className="whitespace-pre-wrap break-words rounded-xl bg-subtle p-2.5 text-ink">{c.input ?? "—"}</p></div>
              <div><div className="mb-1 text-[12px] font-medium text-ink-3">Expected</div><p className="whitespace-pre-wrap break-words rounded-xl bg-ok-soft p-2.5 text-ink">{c.expected ?? "—"}</p></div>
              <div><div className="mb-1 text-[12px] font-medium text-ink-3">Actual</div><p className="whitespace-pre-wrap break-words rounded-xl bg-warn-soft p-2.5 text-ink">{c.actual ?? "—"}</p></div>
            </div>
            {c.judgeNotes && <p className="-mt-2 pb-4 text-[13px] text-ink-2">Judge: {c.judgeNotes}</p>}
          </motion.details>
        ))}
      </div>
    </div>
  );
}
