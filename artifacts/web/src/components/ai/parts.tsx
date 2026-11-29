"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, FileText, Phone, ShieldAlert, Sparkles, X, AlertTriangle, Leaf, Stethoscope } from "lucide-react";
import {
  getGetPatientHomeQueryKey,
  getListAgentActionsQueryKey,
  useDecideAgentAction,
  type AgentAction,
  type AgentStep,
  type Citation,
  type ToolCall,
  type TriageResult,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { errMsg } from "@/components/patient/kit";
import { useToast } from "@/hooks/use-toast";

const URG = {
  emergency: { label: "Emergency", cls: "bg-[#d91f10] text-white", card: "bg-[#d91f10] text-white", Icon: ShieldAlert },
  urgent: { label: "Urgent", cls: "bg-[#ffe1d6] text-[#b2310c]", card: "bg-[#fff1ea] text-[#3a1a12] border border-[#ffd2c2]", Icon: AlertTriangle },
  routine: { label: "Routine", cls: "bg-[#fff1cc] text-[#7a5a00]", card: "bg-[#fffaea] text-[#3b2e0a] border border-[#f9e6ad]", Icon: Stethoscope },
  self_care: { label: "Self care", cls: "bg-[#e6f5ec] text-[#1f6b3f]", card: "bg-[#f3fbf6] text-[#173b26] border border-[#d4ecdd]", Icon: Leaf },
} as const;

export function UrgencyBadge({ urgency }: { urgency: TriageResult["urgency"] }) {
  const u = URG[urgency] ?? URG.routine;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider", u.cls)} data-testid={`badge-urgency-${urgency}`}>
      <u.Icon className="h-3 w-3" />
      {u.label}
    </span>
  );
}

export function TriageCard({ triage }: { triage: TriageResult }) {
  const u = URG[triage.urgency] ?? URG.routine;
  const emergency = triage.urgency === "emergency";
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn("relative overflow-hidden rounded-3xl p-4", u.card)}
      data-testid="card-triage"
    >
      {emergency && <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/15 animate-[pl-breathe_1.6s_ease-in-out_infinite]" />}
      <div className="relative flex items-center justify-between gap-2">
        <span className={cn("inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em]", emergency ? "text-white" : "")}>
          <u.Icon className="h-4 w-4" /> {u.label}
        </span>
        {triage.specialty && <span className={cn("text-[11px] rounded-full px-2 py-0.5", emergency ? "bg-white/20" : "bg-black/5")}>{triage.specialty}</span>}
      </div>
      <div className={cn("relative mt-2 font-domine font-bold text-[17px] leading-snug")}>{triage.recommendedAction}</div>
      <p className={cn("relative mt-1 text-[13px]", emergency ? "text-white/85" : "opacity-75")}>{triage.rationale}</p>
      {triage.redFlags.length > 0 && (
        <div className="relative mt-3 flex flex-wrap gap-1.5">
          {triage.redFlags.map((f) => (
            <span key={f} className={cn("rounded-full px-2.5 py-1 text-[12px]", emergency ? "bg-white/20" : "bg-[#f53b2a]/10 text-[#b3241a]")}>
              {f}
            </span>
          ))}
        </div>
      )}
      {emergency && (
        <a href="tel:108" className="relative mt-4 flex items-center justify-center gap-2 rounded-2xl bg-white py-3.5 font-righteous text-lg text-[#d91f10]" data-testid="button-call-108">
          <Phone className="h-5 w-5" /> Call 108 now
        </a>
      )}
      {triage.guardrail && <div className={cn("relative mt-2 text-[11px]", emergency ? "text-white/70" : "opacity-60")}>Safety rule: {triage.guardrail}</div>}
    </motion.div>
  );
}

export function SuggestionChips({ items, onPick }: { items: string[]; onPick: (s: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((s, i) => (
        <motion.button
          key={s + i}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, transition: { delay: i * 0.05 } }}
          whileTap={{ scale: 0.95 }}
          onClick={() => onPick(s)}
          className="rounded-full border border-[#f6d2ca] bg-white px-3 py-1.5 text-[13px] text-[#a52a1d] hover:bg-[#fff4f1]"
          data-testid={`chip-suggestion-${i}`}
        >
          {s}
        </motion.button>
      ))}
    </div>
  );
}

export function Citations({ items }: { items: Citation[] }) {
  if (!items.length) return null;
  return (
    <div className="space-y-1.5" data-testid="list-citations">
      <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">From your records</div>
      {items.map((c) => (
        <div key={`${c.sourceType}-${c.sourceId}`} className="flex items-start gap-2 rounded-xl bg-[#faf4ef] px-3 py-2 text-[12.5px]">
          <FileText className="h-3.5 w-3.5 mt-0.5 text-[#f53b2a]" />
          <div className="min-w-0">
            <div className="font-medium truncate">{c.title}</div>
            {c.snippet && <div className="text-muted-foreground line-clamp-2">{c.snippet}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

export function AgentTrace({ steps, toolCalls, model }: { steps: AgentStep[]; toolCalls: ToolCall[]; model?: string | null }) {
  const [open, setOpen] = useState(false);
  if (!steps.length && !toolCalls.length) return null;
  return (
    <div className="rounded-2xl bg-[#faf6f2]" data-testid="trace-agent">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between px-3 py-2 text-[12px] text-muted-foreground" data-testid="button-toggle-trace">
        <span className="inline-flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-[#e0a800]" /> How PulseLine thought</span>
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <ol className="relative mx-3 mb-3 border-l border-dashed border-[#f2c9bf] pl-4 space-y-2">
              {steps.map((s, i) => (
                <li key={i} className="relative text-[12px]">
                  <span className={cn("absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full", s.status === "ok" ? "bg-[#f53b2a]" : s.status === "error" ? "bg-[#7a1a12]" : "bg-[#e6d8d0]")} />
                  <span className="font-medium">{s.label}</span>
                  {s.durationMs != null && <span className="text-muted-foreground"> · {s.durationMs}ms</span>}
                  {s.detail && <div className="text-muted-foreground">{s.detail}</div>}
                </li>
              ))}
              {toolCalls.map((t, i) => (
                <li key={`t${i}`} className="relative text-[12px]">
                  <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-sm bg-[#ffc83d]" />
                  <span className="font-mono text-[11px]">{t.tool}</span> <span className="text-muted-foreground">({t.status})</span>
                  {t.resultPreview && <div className="text-muted-foreground line-clamp-2">{t.resultPreview}</div>}
                </li>
              ))}
            </ol>
            {model && <div className="px-3 pb-2 text-[11px] text-muted-foreground">Model: {model}</div>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const RISK = { low: "bg-[#e6f5ec] text-[#1f6b3f]", medium: "bg-[#fff1cc] text-[#7a5a00]", high: "bg-[#ffe1d6] text-[#b2310c]" } as Record<string, string>;

export function ActionCard({ action, onDecided }: { action: AgentAction; onDecided?: (a: AgentAction) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [local, setLocal] = useState<AgentAction>(action);
  const decide = useDecideAgentAction({
    mutation: {
      onSuccess: (a) => {
        setLocal(a);
        onDecided?.(a);
        qc.invalidateQueries({ queryKey: getListAgentActionsQueryKey({ status: "pending" }) });
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
        toast({ title: a.status === "rejected" ? "Declined" : "Approved", description: a.result || a.title });
      },
      onError: (e) => toast({ title: "Could not update", description: errMsg(e), variant: "destructive" }),
    },
  });
  const pending = local.status === "pending";
  return (
    <motion.div layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-3xl bg-white border border-[#f1e4dc] p-4 shadow-[0_10px_30px_-18px_rgba(120,40,20,0.35)]" data-testid={`card-action-${local.id}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Needs your OK</span>
        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase", RISK[local.risk] || RISK.low)}>{local.risk} risk</span>
      </div>
      <div className="mt-1.5 font-domine font-bold text-[15px]">{local.title}</div>
      <p className="text-[13px] text-muted-foreground mt-0.5">{local.summary}</p>
      {pending ? (
        <div className="mt-3 flex gap-2">
          <motion.button whileTap={{ scale: 0.95 }} disabled={decide.isPending} onClick={() => decide.mutate({ id: local.id, data: { decision: "approve" } })} className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#f53b2a] py-2.5 text-sm font-medium text-white disabled:opacity-60" data-testid={`button-approve-${local.id}`}>
            <Check className="h-4 w-4" /> Approve
          </motion.button>
          <motion.button whileTap={{ scale: 0.95 }} disabled={decide.isPending} onClick={() => decide.mutate({ id: local.id, data: { decision: "reject" } })} className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#f6efea] px-4 py-2.5 text-sm text-[#5b4f55] disabled:opacity-60" data-testid={`button-reject-${local.id}`}>
            <X className="h-4 w-4" /> Not now
          </motion.button>
        </div>
      ) : (
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={cn("mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium", local.status === "rejected" ? "bg-[#f3eeea] text-[#6b6066]" : local.status === "failed" ? "bg-[#ffe1d6] text-[#b2310c]" : "bg-[#e6f5ec] text-[#1f6b3f]")}>
          {local.status === "rejected" ? <X className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
          {local.status}
          {local.result ? ` — ${local.result}` : ""}
        </motion.div>
      )}
    </motion.div>
  );
}
