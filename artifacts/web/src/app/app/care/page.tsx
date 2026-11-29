"use client";

import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Building2, HeartPulse, Hospital, Loader2, Plus, Send } from "lucide-react";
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
import { useToast } from "@/hooks/use-toast";
import {
  BottomSheet, Chip, ChipRow, EmptyState, ErrorState, ListGroup, ListRow, PageHeader, PillButton, RowsSkeleton, Segmented, SectionHeader, Shimmer, StatusBadge, errMsg, type IconTone,
} from "@/components/patient/kit";
import { TriageCard } from "@/components/ai/parts";
import { MyAppointments, NearbyHospitals } from "@/components/patient/hospitals";

const URGENCY_TONE: Record<string, IconTone> = { emergency: "brand", urgent: "sun", routine: "info", self_care: "ok" };
const URGENCY_LABEL: Record<string, string> = { emergency: "Emergency", urgent: "Urgent", routine: "Routine", self_care: "Self care" };

function Detail({ rows }: { rows: [string, string | null | undefined][] }) {
  const shown = rows.filter(([, v]) => v);
  if (!shown.length) return null;
  return (
    <dl className="divide-y divide-line rounded-2xl border border-line">
      {shown.map(([k, v]) => (
        <div key={k} className="flex items-start justify-between gap-4 px-4 py-3">
          <dt className="shrink-0 text-[13px] text-ink-3">{k}</dt>
          <dd className="min-w-0 text-right text-[14px] text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function RequestSheet({ r, onClose }: { r: CareRequest | null; onClose: () => void }) {
  return (
    <BottomSheet open={!!r} onOpenChange={(o) => !o && onClose()} title="Request" description={r ? `${r.organizationName || "Any hospital"} · ${format(parseISO(r.createdAt), "d MMM, h:mm a")}` : undefined}>
      {r && (
        <div className="space-y-4">
          <p className="text-[15px] leading-relaxed text-ink">{r.message}</p>
          {r.triage && <TriageCard triage={r.triage} />}
          <Detail rows={[["Status", r.status]]} />
          {r.aiBrief && (
            <section>
              <SectionHeader title="Sent to hospital" />
              <p className="rounded-2xl bg-subtle p-3 text-[14px] leading-relaxed text-ink-2">{r.aiBrief}</p>
            </section>
          )}
        </div>
      )}
    </BottomSheet>
  );
}

function VisitSheet({ v, onClose }: { v: Encounter | null; onClose: () => void }) {
  return (
    <BottomSheet open={!!v} onOpenChange={(o) => !o && onClose()} title={v?.organizationName ?? "Visit"} description={v ? format(parseISO(v.closedAt || v.openedAt), "d MMM yyyy") : undefined}>
      {v && (
        <div className="space-y-4">
          <Detail rows={[
            ["Doctor", v.doctorName ? `Dr. ${v.doctorName.replace(/^Dr\.?\s*/, "")}` : null],
            ["Diagnosis", v.diagnosis],
            ["Follow up", v.followUp],
            ["Status", v.status],
          ]} />
          {!!v.prescriptions?.length && (
            <section>
              <SectionHeader title="Prescriptions" />
              <div className="flex flex-wrap gap-2">{v.prescriptions.map((p) => <StatusBadge key={p} tone="brand">{p}</StatusBadge>)}</div>
            </section>
          )}
          {v.closingSummary && (
            <section>
              <SectionHeader title="Summary" />
              <p className="rounded-2xl bg-subtle p-3 text-[14px] leading-relaxed text-ink-2">{v.closingSummary}</p>
            </section>
          )}
        </div>
      )}
    </BottomSheet>
  );
}

function NewRequestSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [message, setMessage] = useState("");
  const [orgId, setOrgId] = useState<number | undefined>(undefined);
  const [result, setResult] = useState<CareRequest | null>(null);
  const orgs = useListOrganizations();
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
  const close = (o: boolean) => { onOpenChange(o); if (!o) setResult(null); };

  return (
    <BottomSheet open={open} onOpenChange={close} title={result ? "Sent" : "New request"} description={result?.organizationName ? `To ${result.organizationName}` : undefined}>
      {result ? (
        <div className="space-y-3" data-testid="result-care">
          {result.triage ? <TriageCard triage={result.triage} /> : <div className="rounded-2xl bg-subtle p-4 text-[14px] text-ink-2">Triage pending</div>}
          <PillButton variant="outline" size="lg" className="w-full" onClick={() => close(false)} testId="button-dismiss-result">Done</PillButton>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={4}
            aria-label="What's happening"
            placeholder="What's happening?"
            className="w-full resize-none rounded-xl border border-line-strong bg-surface p-3 text-[15px] text-ink placeholder:text-[#a89c95] focus:border-[#f53b2a] focus:outline-none focus:ring-4 focus:ring-[#f53b2a]/10"
            data-testid="input-care-message"
          />
          <div>
            <div className="mb-1.5 text-[13px] font-medium text-ink-2">Hospital</div>
            <ChipRow className="-mx-5 px-5">
              <Chip active={orgId === undefined} onClick={() => setOrgId(undefined)} testId="chip-org-any">Any</Chip>
              {orgs.isLoading && <Shimmer className="h-9 w-28 shrink-0 rounded-full" />}
              {(orgs.data ?? []).map((o) => (
                <Chip key={o.id} active={orgId === o.id} onClick={() => setOrgId(o.id)} testId={`chip-org-${o.id}`}>
                  <Building2 className="h-3.5 w-3.5" />{o.name}
                </Chip>
              ))}
            </ChipRow>
          </div>
          <PillButton type="submit" size="lg" className="w-full" disabled={!message.trim() || create.isPending} testId="button-send-care">
            {create.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Checking urgency</> : <><Send className="h-4 w-4" /> Send</>}
          </PillButton>
        </form>
      )}
    </BottomSheet>
  );
}

export default function CarePage() {
  const [tab, setTab] = useState<"requests" | "visits" | "appointments">("requests");
  const [newOpen, setNewOpen] = useState(false);
  const [req, setReq] = useState<CareRequest | null>(null);
  const [visit, setVisit] = useState<Encounter | null>(null);
  const reqs = useListMyCareRequests();
  const visits = useListMyVisits();

  return (
    <div>
      <PageHeader title="Care" action={<PillButton size="sm" onClick={() => setNewOpen(true)} testId="button-new-care"><Plus className="h-4 w-4" /> New request</PillButton>} />
      <section className="mb-5" data-testid="section-nearby">
        <SectionHeader title="Hospitals near you" />
        <NearbyHospitals limit={5} />
      </section>

      <div className="mb-4">
        <Segmented<"requests" | "appointments" | "visits"> layoutId="care-tab" value={tab} onChange={setTab} options={[{ value: "requests", label: "Requests" }, { value: "appointments", label: "Booked" }, { value: "visits", label: "Visits" }]} />
      </div>

      {tab === "appointments" ? (
        <MyAppointments />
      ) : tab === "requests" ? (
        reqs.isLoading ? <RowsSkeleton rows={3} /> : reqs.isError ? <ErrorState onRetry={() => reqs.refetch()} /> : !reqs.data?.length
          ? <EmptyState icon={HeartPulse} title="No requests yet" action={<PillButton onClick={() => setNewOpen(true)} testId="button-empty-new-care"><Plus className="h-4 w-4" /> New request</PillButton>} />
          : (
            <ListGroup>
              {reqs.data.map((r) => (
                <ListRow
                  key={r.id}
                  onClick={() => setReq(r)}
                  icon={HeartPulse}
                  tone={URGENCY_TONE[r.triage?.urgency ?? ""] ?? "ink"}
                  title={r.message}
                  subtitle={[r.triage ? URGENCY_LABEL[r.triage.urgency] ?? r.triage.urgency : null, r.organizationName || "Any hospital", format(parseISO(r.createdAt), "d MMM")].filter(Boolean).join(" · ")}
                  testId={`card-care-${r.id}`}
                />
              ))}
            </ListGroup>
          )
      ) : visits.isLoading ? <RowsSkeleton rows={3} /> : visits.isError ? <ErrorState onRetry={() => visits.refetch()} /> : !visits.data?.length
        ? <EmptyState icon={Hospital} title="No visits yet" />
        : (
          <ListGroup>
            {visits.data.map((v) => (
              <ListRow
                key={v.id}
                onClick={() => setVisit(v)}
                icon={Hospital}
                tone="sun"
                title={v.organizationName}
                subtitle={[v.diagnosis, format(parseISO(v.closedAt || v.openedAt), "d MMM yyyy")].filter(Boolean).join(" · ")}
                trailing={<StatusBadge tone={v.status === "open" ? "info" : "ink"}>{v.status}</StatusBadge>}
                testId={`card-visit-${v.id}`}
              />
            ))}
          </ListGroup>
        )}

      <NewRequestSheet open={newOpen} onOpenChange={setNewOpen} />
      <RequestSheet r={req} onClose={() => setReq(null)} />
      <VisitSheet v={visit} onClose={() => setVisit(null)} />
    </div>
  );
}
