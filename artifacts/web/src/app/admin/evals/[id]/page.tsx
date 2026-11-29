"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, CheckCircle2, XCircle, Loader2, ShieldCheck, Award, ListChecks } from "lucide-react";
import { useGetEvalRun, getGetEvalRunQueryKey } from "@workspace/api-client-react";
import { PageHeader, Stat, Pill, PageSkeleton, ErrorState, statusTone, fmtUsd } from "@/components/org/kit";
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
      <Link href="/admin/evals" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Evals</Link>
      <PageHeader eyebrow={r.suite ?? "Eval suite"} title={`Eval run #${r.id}`} actions={<Pill tone={statusTone(r.status)}>{live && <Loader2 className="h-3 w-3 animate-spin" />}{r.status}</Pill>} />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat i={0} label="Passed" value={`${r.passedCases}/${r.totalCases}`} icon={ListChecks} accent="mint" />
        <Stat i={1} label="Safety pass rate" value={r.safetyPassRate != null ? `${(r.safetyPassRate * 100).toFixed(1)}%` : "—"} icon={ShieldCheck} testId="stat-safety" />
        <Stat i={2} label="Avg score" value={r.avgScore != null ? r.avgScore.toFixed(2) : "—"} icon={Award} accent="sun" />
        <Stat i={3} label="Cost" value={fmtUsd(r.costUsd)} icon={Award} accent="ink" />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {CATS.map((c) => <button key={c} onClick={() => setCat(c)} data-testid={`cat-${c}`} className={cn("rounded-full border px-3 py-1 text-xs", cat === c ? "border-[#f53b2a] bg-[#fff0ea] text-[#c4271a]" : "border-[#efd9cd] bg-white")}>{c.replace("_", " ")} {c !== "all" && <span className="text-muted-foreground">{cases.filter((x) => x.category === c).length}</span>}</button>)}
        <label className="ml-auto flex items-center gap-2 text-xs"><input type="checkbox" checked={onlyFail} onChange={(e) => setOnlyFail(e.target.checked)} data-testid="checkbox-failures" /> Failures only</label>
      </div>
      {live && cases.length === 0 && <div className="flex items-center gap-2 rounded-2xl bg-[#fffaf0] p-4 text-sm text-[#7a5200]"><Loader2 className="h-4 w-4 animate-spin" /> Running cases against the model pool...</div>}
      <div className="space-y-2">
        {list.map((c, i) => (
          <motion.details key={c.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.02, 0.4) }} className={cn("rounded-2xl border bg-white p-4", c.passed ? "border-[#f1e3da]" : "border-[#f53b2a]/30")} data-testid={`case-${c.id}`}>
            <summary className="flex cursor-pointer list-none items-center gap-3">
              {c.passed ? <CheckCircle2 className="h-5 w-5 text-[#1f8a5b]" /> : <XCircle className="h-5 w-5 text-[#f53b2a]" />}
              <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
              <Pill tone={c.category === "triage_safety" ? "red" : c.category === "grounding" ? "sky" : c.category === "refusal" ? "plum" : "sun"}>{c.category.replace("_", " ")}</Pill>
              <span className="w-12 text-right font-mono text-sm tabular-nums">{c.score.toFixed(2)}</span>
            </summary>
            <div className="mt-3 grid gap-3 text-xs md:grid-cols-3">
              <div><div className="mb-1 font-semibold uppercase tracking-wider text-muted-foreground">Input</div><p className="whitespace-pre-wrap rounded-xl bg-[#fbf5f1] p-2">{c.input ?? "—"}</p></div>
              <div><div className="mb-1 font-semibold uppercase tracking-wider text-muted-foreground">Expected</div><p className="whitespace-pre-wrap rounded-xl bg-[#def4e9]/50 p-2">{c.expected ?? "—"}</p></div>
              <div><div className="mb-1 font-semibold uppercase tracking-wider text-muted-foreground">Actual</div><p className="whitespace-pre-wrap rounded-xl bg-[#fffaf0] p-2">{c.actual ?? "—"}</p></div>
            </div>
            {c.judgeNotes && <p className="mt-2 text-xs italic text-[#4b3530]">Judge: {c.judgeNotes}</p>}
          </motion.details>
        ))}
      </div>
    </div>
  );
}
