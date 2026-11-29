"use client";

import { useState } from "react";
import { format, parseISO } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Check, X } from "lucide-react";
import {
  getListOrgAppointmentsQueryKey,
  useDecideOrgAppointment,
  useListOrgAppointments,
  type Appointment,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Empty, ErrorState, PageHeader, Pill, Skel, btn, errMsg, field } from "@/components/org/kit";

const TONE: Record<Appointment["status"], string> = { requested: "sun", confirmed: "mint", declined: "red", cancelled: "ink" };

function Row({ a }: { a: Appointment }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [note, setNote] = useState("");
  const decide = useDecideOrgAppointment({
    mutation: {
      onSuccess: (r) => {
        qc.invalidateQueries({ queryKey: getListOrgAppointmentsQueryKey() });
        toast({ title: r.status === "confirmed" ? "Visit confirmed" : "Request declined", description: "The patient has been notified." });
      },
      onError: (e) => toast({ title: "Could not update", description: errMsg(e), variant: "destructive" }),
    },
  });
  return (
    <div className="rounded-[22px] border border-[#f1e3da] bg-white px-5 py-4" data-testid={`row-org-appointment-${a.id}`}>
      <div className="flex flex-wrap items-center gap-4">
        <div className="w-28 shrink-0">
          <div className="text-xs text-muted-foreground">{format(parseISO(a.startsAt), "EEE d MMM")}</div>
          <div className="font-domine text-lg font-bold">{format(parseISO(a.startsAt), "h:mm a")}</div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{a.patientName}</span>
            <Pill tone={TONE[a.status]}>{a.status}</Pill>
            {a.source === "ai" && <Pill tone="plum">Booked via assistant</Pill>}
          </div>
          <div className="text-sm text-muted-foreground">{a.reason || "No reason given"}{a.patientPhone ? ` · ${a.patientPhone}` : ""}</div>
        </div>
      </div>
      {a.status === "requested" && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to patient (optional): bring old reports, OPD 2..." className={field} data-testid={`input-appointment-note-${a.id}`} />
          <button onClick={() => decide.mutate({ id: a.id, data: { decision: "confirmed", note: note.trim() || undefined } })} disabled={decide.isPending} className={btn.primary} data-testid={`button-confirm-appointment-${a.id}`}><Check className="h-4 w-4" /> Confirm</button>
          <button onClick={() => decide.mutate({ id: a.id, data: { decision: "declined", note: note.trim() || undefined } })} disabled={decide.isPending} className={btn.ghost} data-testid={`button-decline-appointment-${a.id}`}><X className="h-4 w-4" /> Decline</button>
        </div>
      )}
      {a.note && a.status !== "requested" && <div className={cn("mt-2 text-sm text-muted-foreground")}>Note: {a.note}</div>}
    </div>
  );
}

export default function OrgAppointmentsPage() {
  const q = useListOrgAppointments({ query: { queryKey: getListOrgAppointmentsQueryKey(), refetchInterval: 30000 } });
  const [filter, setFilter] = useState<"open" | "all">("open");
  const now = Date.now();
  const list = (q.data ?? []).filter((a) => filter === "all" || (["requested", "confirmed"].includes(a.status) && new Date(a.startsAt).getTime() > now - 3600_000));
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Front desk"
        title="Appointments"
        sub="Visit requests from patients. Confirm or decline; the patient is told right away."
        actions={
          <div className="flex rounded-full border border-[#efd9cd] bg-white p-1 text-sm">
            {(["open", "all"] as const).map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={cn("rounded-full px-3 py-1", filter === f ? "bg-[#231f24] text-white" : "text-muted-foreground")} data-testid={`filter-appointments-${f}`}>{f === "open" ? "Upcoming" : "All"}</button>
            ))}
          </div>
        }
      />
      {q.isLoading ? (
        <div className="space-y-3"><Skel className="h-20" /><Skel className="h-20" /></div>
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : !list.length ? (
        <Empty icon={CalendarClock} title="No appointment requests" sub="Patients book from the hospital cards in their PulseLine app." />
      ) : (
        <div className="space-y-3">{list.map((a) => <Row key={a.id} a={a} />)}</div>
      )}
    </div>
  );
}
