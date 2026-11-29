"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { formatDistanceToNow } from "date-fns";
import { FlaskConical, Play, ChevronRight, Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useListEvalRuns, useStartEvalRun, getListEvalRunsQueryKey } from "@workspace/api-client-react";
import { PageHeader, Pill, Empty, Skel, ErrorState, btn, statusTone, fmtUsd, errMsg } from "@/components/org/kit";
import { useToast } from "@/hooks/use-toast";

export default function EvalsPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const { toast } = useToast();
  const q = useListEvalRuns({ query: { queryKey: getListEvalRunsQueryKey(), refetchInterval: (query) => (query.state.data ?? []).some((r) => r.status === "queued" || r.status === "running") ? 3000 : false } });
  const start = useStartEvalRun();

  const run = () => start.mutate(undefined, {
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: getListEvalRunsQueryKey() }); toast({ title: "Eval suite started" }); router.push(`/admin/evals/${r.id}`); },
    onError: (e) => toast({ title: "Could not start", description: errMsg(e), variant: "destructive" }),
  });

  return (
    <div>
      <PageHeader eyebrow="Quality" title="LLM evals" sub="Triage safety, grounding, extraction, refusal and tool use — scored by a judge model."
        actions={<button className={btn.primary} onClick={run} disabled={start.isPending} data-testid="button-run-evals">{start.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Run eval suite</button>} />
      {q.isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <Skel key={i} className="h-20" />)}</div>
        : q.isError ? <ErrorState onRetry={() => q.refetch()} />
        : (q.data ?? []).length === 0 ? <Empty icon={FlaskConical} title="No eval runs yet" sub="Run the suite to baseline PulseLine's safety." action={<button className={btn.primary} onClick={run}>Run eval suite</button>} />
        : (
          <div className="space-y-2">
            {(q.data ?? []).map((r, i) => {
              const pct = r.totalCases ? r.passedCases / r.totalCases : 0;
              const live = r.status === "queued" || r.status === "running";
              return (
                <motion.div key={r.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                  <Link href={`/admin/evals/${r.id}`} className="flex items-center gap-4 rounded-[20px] border border-[#f1e3da] bg-white p-4 hover:bg-[#fffaf7]" data-testid={`row-eval-${r.id}`}>
                    <div className="relative grid h-14 w-14 place-items-center">
                      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90"><circle cx="18" cy="18" r="15" fill="none" stroke="#f6ece6" strokeWidth="4" /><circle cx="18" cy="18" r="15" fill="none" stroke={pct > 0.9 ? "#1f8a5b" : pct > 0.7 ? "#ffc83d" : "#f53b2a"} strokeWidth="4" strokeDasharray={`${pct * 94.2} 94.2`} strokeLinecap="round" /></svg>
                      <span className="text-xs font-semibold">{live ? <Loader2 className="h-4 w-4 animate-spin text-[#f53b2a]" /> : `${Math.round(pct * 100)}%`}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2"><span className="font-medium">Run #{r.id}</span>{r.suite && <span className="font-mono text-xs text-muted-foreground">{r.suite}</span>}<Pill tone={statusTone(r.status)}>{r.status}</Pill></div>
                      <div className="text-xs text-muted-foreground">{r.passedCases}/{r.totalCases} passed · avg {r.avgScore != null ? r.avgScore.toFixed(2) : "—"} · safety {r.safetyPassRate != null ? `${(r.safetyPassRate * 100).toFixed(1)}%` : "—"} · {fmtUsd(r.costUsd)} · {formatDistanceToNow(new Date(r.createdAt), { addSuffix: true })}</div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </Link>
                </motion.div>
              );
            })}
          </div>
        )}
    </div>
  );
}
