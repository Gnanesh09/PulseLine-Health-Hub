"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { formatDistanceToNow } from "date-fns";
import { BellRing, ShieldAlert, Sparkles, Check } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useListOrgCareRequests, useUpdateCareRequest, getListOrgCareRequestsQueryKey, getGetOrgDashboardQueryKey, type CareRequestStatus } from "@workspace/api-client-react";
import { PageHeader, Pill, Empty, Skel, ErrorState, urgencyTone, statusTone } from "@/components/org/kit";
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

  return (
    <div>
      <PageHeader eyebrow="Inbox" title="Care requests" sub="Each request was triaged by PulseLine AI with deterministic safety guardrails before reaching you." />
      <div className="mb-5 inline-flex gap-1 rounded-full bg-[#fbf1eb] p-1">
        {(["active", "all"] as const).map((s) => (
          <button key={s} onClick={() => setFilter(s)} data-testid={`filter-${s}`} className={cn("rounded-full px-4 py-1.5 text-sm capitalize", filter === s ? "bg-white font-medium text-[#c4271a] shadow-sm" : "text-muted-foreground")}>{s}</button>
        ))}
      </div>
      {q.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skel key={i} className="h-56" />)}</div>
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : list.length === 0 ? (
        <Empty icon={BellRing} title="Inbox clear" sub="New requests from patients appear here with an AI brief and urgency." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <AnimatePresence>
            {list.map((r, i) => {
              const u = r.triage?.urgency;
              return (
                <motion.article layout key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ delay: i * 0.03 }}
                  className={cn("relative overflow-hidden rounded-[22px] border bg-white p-5", u === "emergency" ? "border-[#f53b2a]/40" : "border-[#f1e3da]")} data-testid={`card-request-${r.id}`}>
                  {u === "emergency" && <span className="absolute inset-y-0 left-0 w-1.5 bg-[#f53b2a]" />}
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-domine text-lg font-semibold">{r.patientName}</div>
                      <div className="text-xs text-muted-foreground">{r.patientPulseId} · {formatDistanceToNow(new Date(r.createdAt), { addSuffix: true })}</div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Pill tone={urgencyTone(u)} testId={`urgency-${r.id}`}>{(u ?? "untriaged").replace("_", " ")}</Pill>
                      <Pill tone={statusTone(r.status)}>{r.status}</Pill>
                    </div>
                  </div>
                  <p className="mt-3 rounded-xl bg-[#fbf5f1] p-3 text-sm italic text-[#4b3530]">"{r.message}"</p>
                  {r.aiBrief && (
                    <div className="mt-3 flex gap-2 text-sm"><Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#f5a623]" /><p>{r.aiBrief}</p></div>
                  )}
                  {r.triage && r.triage.redFlags.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4 text-[#f53b2a]" />
                      {r.triage.redFlags.map((f) => <Pill key={f} tone="red">{f}</Pill>)}
                    </div>
                  )}
                  {r.triage && (
                    <div className="mt-3 text-xs text-muted-foreground">
                      Recommended: <span className="text-foreground">{r.triage.recommendedAction}</span>
                      {r.triage.specialty && <> · {r.triage.specialty}</>} · confidence {Math.round(r.triage.confidence * 100)}%
                      {r.triage.guardrail && <> · guardrail <span className="font-mono">{r.triage.guardrail}</span></>}
                    </div>
                  )}
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {ACTIONS.map((a) => (
                      <button key={a.s} disabled={upd.isPending || r.status === a.s} onClick={() => setStatus(r.id, a.s)} data-testid={`button-${a.s}-${r.id}`}
                        className={cn("inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition active:scale-95",
                          r.status === a.s ? "border-[#1f8a5b]/30 bg-[#def4e9] text-[#17704a]" : a.s === "escalated" ? "border-[#ffd6cf] text-[#c4271a] hover:bg-[#fff0ea]" : "border-[#efd9cd] hover:bg-[#fff4ef]")}>
                        {r.status === a.s && <Check className="h-3 w-3" />}{a.label}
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
