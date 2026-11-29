"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { formatDistanceToNow } from "date-fns";
import { BellRing, ShieldAlert, Sparkles, Check } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useListOrgCareRequests, useUpdateCareRequest, getListOrgCareRequestsQueryKey, getGetOrgDashboardQueryKey, type CareRequestStatus } from "@workspace/api-client-react";
import { PageHeader, Pill, Empty, Skel, ErrorState, FilterChips, urgencyTone, statusTone } from "@/components/org/kit";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const ACTIONS: { s: CareRequestStatus; label: string }[] = [
  { s: "acknowledged", label: "Acknowledge" },
  { s: "scheduled", label: "Scheduled" },
  { s: "resolved", label: "Resolve" },
  { s: "escalated", label: "Escalate" },
];
const ORDER = { emergency: 0, urgent: 1, routine: 2, self_care: 3 } as Record<string, number>;

export default function RequestsPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const q = useListOrgCareRequests();
  const upd = useUpdateCareRequest();
  const [filter, setFilter] = useState<"active" | "all">("active");

  const list = (q.data ?? [])
    .filter((r) => filter === "all" || !["resolved"].includes(r.status))
    .sort((a, b) => (ORDER[a.triage?.urgency ?? "routine"] ?? 9) - (ORDER[b.triage?.urgency ?? "routine"] ?? 9));

  const setStatus = (id: number, status: CareRequestStatus) =>
    upd.mutate({ id, data: { status } }, {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getListOrgCareRequestsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetOrgDashboardQueryKey() });
        toast({ title: `Marked ${status}` });
      },
    });

  const active = (q.data ?? []).filter((r) => r.status !== "resolved").length;
  return (
    <div>
      <PageHeader title="Care requests" sub={q.data ? `${active} active` : undefined} />
      <div className="mb-4">
        <FilterChips<"active" | "all"> value={filter} onChange={setFilter} options={[{ value: "active", label: "Active" }, { value: "all", label: "All" }]} />
      </div>
      {q.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skel key={i} className="h-48 rounded-2xl" />)}</div>
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : list.length === 0 ? (
        <Empty icon={BellRing} title="Inbox clear" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <AnimatePresence>
            {list.map((r) => {
              const u = r.triage?.urgency;
              return (
                <motion.article layout key={r.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }}
                  className={cn("relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-surface p-4 shadow-card", u === "emergency" ? "border-[#f53b2a]/40" : "border-line")} data-testid={`card-request-${r.id}`}>
                  {u === "emergency" && <span className="absolute inset-y-0 left-0 w-1 bg-[#f53b2a]" />}
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[15px] font-semibold text-ink">{r.patientName}</div>
                      <div className="truncate text-[12px] text-ink-3"><span className="font-mono">{r.patientPulseId}</span> · {formatDistanceToNow(new Date(r.createdAt), { addSuffix: true })}</div>
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      <Pill tone={urgencyTone(u)} testId={`urgency-${r.id}`}>{(u ?? "untriaged").replace("_", " ")}</Pill>
                      <Pill tone={statusTone(r.status)}>{r.status}</Pill>
                    </div>
                  </div>
                  <p className="mt-3 break-words text-[14px] text-ink">{r.message}</p>
                  {r.aiBrief && (
                    <div className="mt-2 flex gap-2 rounded-xl bg-subtle p-2.5 text-[13px] text-ink-2"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" /><p className="min-w-0 break-words">{r.aiBrief}</p></div>
                  )}
                  {r.triage && r.triage.redFlags.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4 text-[#e0321f]" aria-label="Red flags" />
                      {r.triage.redFlags.map((f) => <Pill key={f} tone="red">{f}</Pill>)}
                    </div>
                  )}
                  {r.triage && (
                    <div className="mt-2 text-[12px] text-ink-3">
                      {r.triage.recommendedAction}{r.triage.specialty && <> · {r.triage.specialty}</>} · {Math.round(r.triage.confidence * 100)}%
                    </div>
                  )}
                  <div className="mt-auto grid grid-cols-2 gap-1.5 pt-3 sm:grid-cols-4">
                    {ACTIONS.map((a) => (
                      <button key={a.s} disabled={upd.isPending || r.status === a.s} onClick={() => setStatus(r.id, a.s)} data-testid={`button-${a.s}-${r.id}`}
                        className={cn("inline-flex h-11 items-center justify-center gap-1 rounded-xl border px-2 text-[13px] font-medium transition active:scale-[0.98] disabled:cursor-default",
                          r.status === a.s ? "border-transparent bg-ok-soft text-ok" : a.s === "escalated" ? "border-[#fbd9d2] text-brand-ink hover:bg-brand-soft" : "border-line-strong text-ink hover:bg-subtle")}>
                        {r.status === a.s && <Check className="h-3.5 w-3.5" />}{a.label}
                      </button>
                    ))}
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
