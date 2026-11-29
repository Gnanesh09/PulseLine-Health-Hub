"use client";

import { useState } from "react";
import { formatDistanceToNow, parseISO } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, MapPin, Phone, Siren } from "lucide-react";
import {
  getListOrgEmergenciesQueryKey,
  useListOrgEmergencies,
  useResolveOrgEmergency,
  type EmergencyOffer,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Empty, ErrorState, PageHeader, Pill, Skel, btn, errMsg, urgencyTone } from "@/components/org/kit";
import { PatientFacts } from "@/components/org/emergency-alert";

const OFFER_LABEL: Record<string, { label: string; tone: string }> = {
  pending: { label: "Waiting for you", tone: "red" },
  accepted: { label: "Accepted by you", tone: "mint" },
  declined: { label: "Declined", tone: "ink" },
  expired: { label: "Missed (timed out)", tone: "sun" },
  withdrawn: { label: "Taken by another hospital", tone: "ink" },
};

function Row({ o }: { o: EmergencyOffer }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(o.status === "accepted" && o.emergency.status === "accepted");
  const resolve = useResolveOrgEmergency({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getListOrgEmergenciesQueryKey() });
        toast({ title: "Emergency closed" });
      },
      onError: (e) => toast({ title: "Could not close", description: errMsg(e), variant: "destructive" }),
    },
  });
  const s = OFFER_LABEL[o.status] ?? OFFER_LABEL.declined!;
  const live = o.emergency.acceptedByUs && o.emergency.status === "accepted";
  return (
    <div className={cn("rounded-[22px] border bg-white", live ? "border-[#9fdcb8]" : "border-[#f1e3da]")} data-testid={`row-emergency-${o.offerId}`}>
      <button onClick={() => setOpen((x) => !x)} className="flex w-full items-center gap-4 px-5 py-4 text-left">
        <div className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-2xl", live ? "bg-[#def4e9] text-[#17704a]" : "bg-[#ffe5df] text-[#c4271a]")}><Siren className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{o.patient.name}</span>
            {o.patient.age != null && <span className="text-sm text-muted-foreground">{o.patient.age}y</span>}
            {o.emergency.triage && <Pill tone={urgencyTone(o.emergency.triage.urgency)}>{o.emergency.triage.urgency}</Pill>}
            <Pill tone={s.tone}>{o.status === "withdrawn" && o.emergency.acceptedByName ? `Taken by ${o.emergency.acceptedByName}` : s.label}</Pill>
            {live && <Pill tone="mint">Patient on the way</Pill>}
            {o.emergency.status === "resolved" && o.emergency.acceptedByUs && <Pill tone="ink">Closed</Pill>}
          </div>
          <div className="mt-0.5 truncate text-sm text-muted-foreground">{o.emergency.transcript || "SOS without words"}</div>
        </div>
        <div className="hidden text-right text-xs text-muted-foreground sm:block">
          {formatDistanceToNow(parseISO(o.offeredAt), { addSuffix: true })}
          {o.distanceKm != null && <div>{o.distanceKm} km</div>}
        </div>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-[#f6ece6] px-5 py-4">
          {o.emergency.aiBrief && <div className="rounded-2xl bg-[#fff4e8] p-3.5 text-[13.5px] leading-relaxed">{o.emergency.aiBrief}</div>}
          {o.emergency.hasAudio && <audio controls preload="none" src={`/api/org/emergencies/${o.emergency.id}/audio`} className="w-full" />}
          <PatientFacts o={o} />
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {o.patient.phone && <a href={`tel:${o.patient.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 text-[#c4271a] underline"><Phone className="h-4 w-4" /> {o.patient.phone}</a>}
            {o.patient.emergencyContactPhone && <span className="text-muted-foreground">Family: {o.patient.emergencyContactName} {o.patient.emergencyContactPhone}</span>}
            {o.location && <a href={o.location.mapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#c4271a] underline"><MapPin className="h-4 w-4" /> Location</a>}
            {live && (
              <button onClick={() => resolve.mutate({ id: o.emergency.id })} disabled={resolve.isPending} className={cn(btn.ghost, "ml-auto")} data-testid={`button-resolve-${o.emergency.id}`}>
                Patient arrived, close emergency
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function OrgEmergenciesPage() {
  const q = useListOrgEmergencies(undefined, { query: { queryKey: getListOrgEmergenciesQueryKey(), refetchInterval: 15000 } });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Live" title="Emergencies" sub="SOS requests offered to your hospital. New ones pop up on every page with an alarm until someone responds." />
      {q.isLoading ? (
        <div className="space-y-3"><Skel className="h-20" /><Skel className="h-20" /></div>
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <Empty icon={Siren} title="No emergencies yet" sub="When a patient nearby holds the SOS button, it appears here and as a full-screen alert." />
      ) : (
        <div className="space-y-3">{q.data.map((o) => <Row key={o.offerId} o={o} />)}</div>
      )}
    </div>
  );
}
