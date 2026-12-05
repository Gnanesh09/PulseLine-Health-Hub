"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { CalendarClock, Hospital, Loader2, LocateFixed, MapPin, Navigation, Phone } from "lucide-react";
import {
  getGetHospitalSlotsQueryKey,
  getListMyAppointmentsQueryKey,
  getListNearbyHospitalsQueryKey,
  useCancelMyAppointment,
  useGetHospitalSlots,
  useListMyAppointments,
  useListNearbyHospitals,
  useRequestAppointment,
  useUpdateMyLocation,
  type Appointment,
  type HospitalCard as HospitalCardData,
} from "@workspace/api-client-react";
import { cn, formatHospitalTime } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { getPosition } from "@/lib/realtime";
import { BottomSheet, EmptyState, ErrorState, PillButton, Shimmer, errMsg, fieldCls } from "@/components/patient/kit";

const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

export function HospitalCard({ h, onBook, compact }: { h: HospitalCardData; onBook?: (h: HospitalCardData) => void; compact?: boolean }) {
  return (
    <div className="rounded-3xl bg-white border border-[#f1e4dc] p-4" data-testid={`card-hospital-${h.id}`}>
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#fff1ee] text-[#c4281a]"><Hospital className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-[14.5px] leading-snug">{h.name}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground">
            <span className="capitalize">{h.type}</span>
            {h.distanceKm != null && <span className="inline-flex items-center gap-0.5"><MapPin className="h-3 w-3" />{h.distanceKm} km</span>}
            <span className={cn("rounded-full px-1.5 py-px text-[11px] font-medium", h.openNow ? "bg-[#e6f6ec] text-[#1f7a43]" : "bg-[#f4ece6] text-[#7d7177]")}>
              {h.open24x7 ? "Open 24x7" : h.openNow ? `Open · ${h.hours ?? ""}` : `Closed${h.hours ? ` · ${h.hours}` : ""}`}
            </span>
          </div>
          {!compact && h.address && <div className="mt-1 text-[12px] text-muted-foreground line-clamp-1">{h.address}, {h.city}</div>}
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <a href={telHref(h.phone)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#fff1ee] px-3 py-2 text-[13px] font-medium text-[#c4281a]" data-testid={`link-call-${h.id}`}>
          <Phone className="h-3.5 w-3.5" /> Call
        </a>
        <a href={h.directionsUrl} target="_blank" rel="noreferrer" className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-[#efe2da] px-3 py-2 text-[13px] font-medium" data-testid={`link-directions-${h.id}`}>
          <Navigation className="h-3.5 w-3.5" /> Directions
        </a>
        {onBook && (
          <button onClick={() => onBook(h)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#231f24] px-3 py-2 text-[13px] font-medium text-white" data-testid={`button-book-${h.id}`}>
            <CalendarClock className="h-3.5 w-3.5" /> Book
          </button>
        )}
      </div>
    </div>
  );
}

export function BookVisitSheet({ hospital, onClose, defaultReason, elevated }: { hospital: HospitalCardData | null; onClose: () => void; defaultReason?: string; elevated?: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const id = hospital?.id ?? 0;
  const slots = useGetHospitalSlots(id, { query: { enabled: !!hospital, queryKey: getGetHospitalSlotsQueryKey(id) } });
  const [dayIdx, setDayIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [reason, setReason] = useState(defaultReason ?? "");
  const book = useRequestAppointment({
    mutation: {
      onSuccess: (a) => {
        toast({ title: "Visit requested", description: `${a.organizationName} will confirm ${formatHospitalTime(a.startsAt, "EEE d MMM, h:mm a")}.` });
        qc.invalidateQueries({ queryKey: getListMyAppointmentsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetHospitalSlotsQueryKey(id) });
        setPicked(null);
        onClose();
      },
      onError: (e) => toast({ title: "Could not book", description: errMsg(e), variant: "destructive" }),
    },
  });
  const days = slots.data?.days ?? [];
  const day = days[Math.min(dayIdx, Math.max(0, days.length - 1))];

  return (
    <BottomSheet elevated={elevated} open={!!hospital} onOpenChange={(o) => !o && onClose()} title={hospital ? `Book at ${hospital.name}` : "Book a visit"} description="Pick a time. The hospital confirms it and you get a note here.">
      {slots.isLoading ? (
        <Shimmer className="h-40" />
      ) : slots.isError ? (
        <ErrorState onRetry={() => slots.refetch()} />
      ) : !days.length ? (
        <EmptyState icon={CalendarClock} title="No open slots" body="Nothing free in the next 3 days. Try calling the hospital." />
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
            {days.map((d, i) => (
              <button key={d.date} onClick={() => { setDayIdx(i); setPicked(null); }} className={cn("shrink-0 rounded-2xl border px-3.5 py-2 text-left", i === dayIdx ? "border-[#231f24] bg-[#231f24] text-white" : "border-[#efe2da] bg-white")} data-testid={`button-day-${d.date}`}>
                <div className="text-[11px] opacity-70">{format(parseISO(d.date), "EEE")}</div>
                <div className="text-[14px] font-semibold">{format(parseISO(d.date), "d MMM")}</div>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {day?.slots.map((s) => (
              <button
                key={s.startsAt}
                disabled={!s.available}
                onClick={() => setPicked(s.startsAt)}
                className={cn(
                  "rounded-xl border py-2 text-[13px] font-medium transition-colors disabled:opacity-35 disabled:line-through",
                  picked === s.startsAt ? "border-[#f53b2a] bg-[#f53b2a] text-white" : "border-[#efe2da] bg-white hover:border-[#f53b2a]/50",
                )}
                data-testid={`button-slot-${s.startsAt}`}
              >
                {formatHospitalTime(s.startsAt, "h:mm a")}
              </button>
            ))}
          </div>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason (optional), e.g. BP review" className={fieldCls} data-testid="input-appointment-reason" />
          <PillButton
            className="w-full py-3.5"
            disabled={!picked || book.isPending}
            onClick={() => picked && hospital && book.mutate({ data: { organizationId: hospital.id, startsAt: picked, reason: reason.trim() || undefined } })}
            testId="button-confirm-booking"
          >
            {book.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />}
            {picked ? `Request ${formatHospitalTime(picked, "EEE d MMM, h:mm a")}` : "Pick a time"}
          </PillButton>
        </div>
      )}
    </BottomSheet>
  );
}

/** Nearby hospitals list with "use my location" and booking. */
export function NearbyHospitals({ limit, type, bookReason, elevated }: { limit?: number; type?: "hospital" | "clinic"; bookReason?: string; elevated?: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const params = type ? { type } : undefined;
  const list = useListNearbyHospitals(params, { query: { queryKey: getListNearbyHospitalsQueryKey(params) } });
  const [booking, setBooking] = useState<HospitalCardData | null>(null);
  const [locating, setLocating] = useState(false);
  const saveLoc = useUpdateMyLocation();

  const useMyLocation = async () => {
    setLocating(true);
    const pos = await getPosition(6000);
    setLocating(false);
    if (!pos) {
      toast({ title: "Location not available", description: "Allow location access in your browser to sort by distance.", variant: "destructive" });
      return;
    }
    await saveLoc.mutateAsync({ data: pos }).catch(() => undefined);
    qc.invalidateQueries({ queryKey: getListNearbyHospitalsQueryKey(params) });
  };

  const hospitals = (list.data?.hospitals ?? []).slice(0, limit ?? 50);
  const src = list.data?.locationSource;
  return (
    <div className="space-y-2.5" data-testid="list-nearby-hospitals">
      <div className="flex items-center justify-between px-1 text-[12px] text-muted-foreground">
        <span>{src === "gps" ? "Distances from where you are now" : src === "home" ? "Distances from your home pin" : src === "profile" ? "Distances from your last known location" : src === "city" ? "Distances from your city centre" : "Add your location to sort by distance"}</span>
        <button onClick={useMyLocation} disabled={locating} className="inline-flex items-center gap-1 font-medium text-[#c4281a]" data-testid="button-use-location">
          {locating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LocateFixed className="h-3.5 w-3.5" />} Use my location
        </button>
      </div>
      {list.isLoading ? (
        <><Shimmer className="h-28" /><Shimmer className="h-28" /></>
      ) : list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !hospitals.length ? (
        <EmptyState icon={Hospital} title="No hospitals yet" body="No approved hospitals are on PulseLine near you yet." />
      ) : (
        hospitals.map((h) => <HospitalCard key={h.id} h={h} onBook={setBooking} />)
      )}
      <BookVisitSheet hospital={booking} onClose={() => setBooking(null)} defaultReason={bookReason} elevated={elevated} />
    </div>
  );
}

function AppointmentRow({ a }: { a: Appointment }) {
  const qc = useQueryClient();
  const cancel = useCancelMyAppointment({ mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListMyAppointmentsQueryKey() }) } });
  const tone = { requested: "bg-[#fff6db] text-[#7a5a00]", confirmed: "bg-[#e6f6ec] text-[#1f7a43]", declined: "bg-[#ffe5df] text-[#a52a1d]", cancelled: "bg-[#f4ece6] text-[#7d7177]" }[a.status];
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white border border-[#f1e4dc] px-3.5 py-3" data-testid={`row-appointment-${a.id}`}>
      <CalendarClock className="h-5 w-5 shrink-0 text-[#c4281a]" />
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-medium truncate">{a.organizationName}</div>
        <div className="text-[12px] text-muted-foreground">{formatHospitalTime(a.startsAt, "EEE d MMM, h:mm a")}{a.note ? ` · ${a.note}` : ""}</div>
      </div>
      <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", tone)}>{a.status}</span>
      {(a.status === "requested" || a.status === "confirmed") && new Date(a.startsAt) > new Date() && (
        <button onClick={() => cancel.mutate({ id: a.id })} disabled={cancel.isPending} className="text-[12px] text-muted-foreground underline" data-testid={`button-cancel-appointment-${a.id}`}>Cancel</button>
      )}
    </div>
  );
}

export function MyAppointments() {
  const list = useListMyAppointments();
  if (list.isLoading) return <Shimmer className="h-16" />;
  if (list.isError) return <ErrorState onRetry={() => list.refetch()} />;
  if (!list.data?.length) return <EmptyState icon={CalendarClock} title="No visits booked" body="Book a visit from a hospital card above." />;
  return <div className="space-y-2">{list.data.map((a) => <AppointmentRow key={a.id} a={a} />)}</div>;
}
