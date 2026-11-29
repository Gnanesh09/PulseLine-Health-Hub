"use client";

import { useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Building2, ChevronDown, HeartPulse, Hospital, Loader2, Send, Sparkles } from "lucide-react";
import {
  getListMyCareRequestsQueryKey,
  getGetPatientHomeQueryKey,
  useCreateCareRequest,
  useListMyCareRequests,
  useListMyVisits,
  useListOrganizations,
  type CareRequest,
  type Encounter,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { EmptyState, ErrorState, PillButton, Shimmer, errMsg } from "@/components/patient/kit";
import { TriageCard, UrgencyBadge } from "@/components/ai/parts";
import { MyAppointments, NearbyHospitals } from "@/components/patient/hospitals";

function RequestCard({ r }: { r: CareRequest }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-3xl bg-white border border-[#f1e4dc] p-4" data-testid={`card-care-${r.id}`}>
      <button onClick={() => setOpen((o) => !o)} className="w-full text-left" data-testid={`button-expand-care-${r.id}`}>
        <div className="flex items-center justify-between gap-2">
          {r.triage ? <UrgencyBadge urgency={r.triage.urgency} /> : <span className="text-[11px] text-muted-foreground">Awaiting triage</span>}
          <span className="text-[11px] rounded-full bg-[#f4ece6] px-2 py-0.5">{r.status}</span>
        </div>
        <div className="mt-2 text-[14px] line-clamp-2">{r.message}</div>
        <div className="mt-1 flex items-center justify-between text-[12px] text-muted-foreground">
          <span>{r.organizationName || "Any PulseLine hospital"} · {format(parseISO(r.createdAt), "d MMM")}</span>
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
        </div>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="pt-3 space-y-2">
              {r.triage && <TriageCard triage={r.triage} />}
              {r.aiBrief && <div className="rounded-2xl bg-[#faf4ef] p-3 text-[12.5px]"><div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground mb-1">What the hospital sees</div>{r.aiBrief}</div>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function VisitCard({ v }: { v: Encounter }) {
  return (
    <div className="rounded-3xl bg-white border border-[#f1e4dc] p-4" data-testid={`card-visit-${v.id}`}>
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#fff6db] text-[#7a5a00]"><Hospital className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-[14.5px]">{v.organizationName}</div>
          <div className="text-[12px] text-muted-foreground">{v.doctorName ? `Dr. ${v.doctorName.replace(/^Dr\.?\s*/, "")} · ` : ""}{format(parseISO(v.closedAt || v.openedAt), "d MMM yyyy")}</div>
        </div>
        <span className="text-[11px] rounded-full bg-[#f4ece6] px-2 py-0.5">{v.status}</span>
      </div>
      {v.diagnosis && <div className="mt-3 text-[13.5px]"><span className="text-muted-foreground">Diagnosis: </span>{v.diagnosis}</div>}
      {!!v.prescriptions?.length && <div className="mt-2 flex flex-wrap gap-1.5">{v.prescriptions.map((p) => <span key={p} className="rounded-full bg-[#fff1ee] px-2.5 py-1 text-[12px] text-[#a52a1d]">{p}</span>)}</div>}
      {v.closingSummary && <div className="mt-3 rounded-2xl bg-[#faf4ef] p-3 text-[13px] leading-relaxed"><div className="flex items-center gap-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground mb-1"><Sparkles className="h-3 w-3" /> Visit summary</div>{v.closingSummary}</div>}
      {v.followUp && <div className="mt-2 text-[12.5px] text-[#c4281a]">Follow up: {v.followUp}</div>}
    </div>
  );
}

export default function CarePage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [message, setMessage] = useState("");
  const [orgId, setOrgId] = useState<number | undefined>(undefined);
  const [result, setResult] = useState<CareRequest | null>(null);
  const [tab, setTab] = useState<"requests" | "visits" | "appointments">("requests");
  const orgs = useListOrganizations();
  const reqs = useListMyCareRequests();
  const visits = useListMyVisits();
  const create = useCreateCareRequest({
    mutation: {
      onSuccess: (r) => {
        setResult(r); setMessage("");
        qc.invalidateQueries({ queryKey: getListMyCareRequestsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
      },
      onError: (e) => toast({ title: "Could not send", description: errMsg(e), variant: "destructive" }),
    },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (message.trim()) create.mutate({ data: { message, organizationId: orgId } }); };

  return (
    <div className="pt-1 space-y-6">
      <div className="px-1">
        <h1 className="font-domine text-[26px] font-bold leading-tight">Ask a hospital</h1>
        <p className="text-[13.5px] text-muted-foreground">Tell us what&apos;s happening. PulseLine checks how urgent it is first, then sends a clear brief to the hospital.</p>
      </div>

      <form onSubmit={submit} className="rounded-[28px] bg-white border border-[#f1e4dc] p-4 space-y-3 shadow-[0_14px_40px_-24px_rgba(120,40,20,0.4)]">
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} placeholder="Papa (68) has had chest tightness since evening and is sweating..." className="w-full resize-none bg-transparent text-[15px] focus:outline-none placeholder:text-[#b9aaa2]" data-testid="input-care-message" />
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          <button type="button" onClick={() => setOrgId(undefined)} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-[12.5px]", orgId === undefined ? "bg-[#231f24] text-white border-[#231f24]" : "border-[#efe2da]")} data-testid="chip-org-any">Any hospital</button>
          {orgs.isLoading && <Shimmer className="h-8 w-28 shrink-0" />}
          {(orgs.data ?? []).map((o) => (
            <button type="button" key={o.id} onClick={() => setOrgId(o.id)} className={cn("shrink-0 inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[12.5px]", orgId === o.id ? "bg-[#231f24] text-white border-[#231f24]" : "border-[#efe2da]")} data-testid={`chip-org-${o.id}`}>
              <Building2 className="h-3 w-3" />{o.name}<span className="opacity-60">· {o.city}</span>
            </button>
          ))}
        </div>
        <PillButton type="submit" className="w-full py-3.5" disabled={!message.trim() || create.isPending} testId="button-send-care">
          {create.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Checking urgency...</> : <><Send className="h-4 w-4" /> Send</>}
        </PillButton>
      </form>

      <AnimatePresence>
        {result && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-2" data-testid="result-care">
            <div className="px-1 text-[13px] text-muted-foreground">Sent{result.organizationName ? ` to ${result.organizationName}` : ""}. Here&apos;s what PulseLine found first:</div>
            {result.triage ? <TriageCard triage={result.triage} /> : <div className="rounded-3xl bg-[#faf4ef] p-4 text-sm">Triage will appear shortly.</div>}
            <button onClick={() => setResult(null)} className="text-[12.5px] text-muted-foreground underline px-1" data-testid="button-dismiss-result">Dismiss</button>
          </motion.div>
        )}
      </AnimatePresence>

      <section className="space-y-2" data-testid="section-nearby">
        <div className="px-1">
          <h2 className="font-domine text-[20px] font-bold leading-tight">Hospitals near you</h2>
          <p className="text-[12.5px] text-muted-foreground">Call, get directions, or book a visit.</p>
        </div>
        <NearbyHospitals limit={5} />
      </section>

      <div className="flex rounded-full bg-[#f4e9e2] p-1">
        {(["requests", "appointments", "visits"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className="relative flex-1 rounded-full py-2 text-[13px] font-medium" data-testid={`tab-${t}`}>
            {tab === t && <motion.span layoutId="care-tab" className="absolute inset-0 rounded-full bg-white shadow-sm" />}
            <span className={cn("relative", tab === t ? "text-[#c4281a]" : "text-[#7d7177]")}>{t === "requests" ? "My requests" : t === "appointments" ? "Booked" : "Hospital visits"}</span>
          </button>
        ))}
      </div>

      {tab === "appointments" ? (
        <MyAppointments />
      ) : tab === "requests" ? (
        reqs.isLoading ? <Shimmer className="h-24" /> : reqs.isError ? <ErrorState onRetry={() => reqs.refetch()} /> : !reqs.data?.length
          ? <EmptyState icon={HeartPulse} title="No requests yet" body="When something worries you, write it above. Help is a message away." />
          : <div className="space-y-2.5">{reqs.data.map((r) => <RequestCard key={r.id} r={r} />)}</div>
      ) : visits.isLoading ? <Shimmer className="h-24" /> : visits.isError ? <ErrorState onRetry={() => visits.refetch()} /> : !visits.data?.length
        ? <EmptyState icon={Hospital} title="No visits yet" body="Show your Pulse Card at a PulseLine hospital — the visit lands here with the doctor's summary." />
        : <div className="space-y-2.5">{visits.data.map((v) => <VisitCard key={v.id} v={v} />)}</div>}
    </div>
  );
}
