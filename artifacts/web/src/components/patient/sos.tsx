"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Mic, Phone, Send, ShieldAlert, Siren, X } from "lucide-react";
import {
  getGetMyEmergencyQueryKey,
  getGetPatientHomeQueryKey,
  getListMyCareRequestsQueryKey,
  getListMyEmergenciesQueryKey,
  useCancelMyEmergency,
  useDispatchMyEmergency,
  useGetMyEmergency,
  useListMyEmergencies,
  useRaiseSos,
  type Emergency,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { useRecorder } from "@/lib/voice";
import { getPosition, useRealtime } from "@/lib/realtime";
import { TriageCard } from "@/components/ai/parts";
import { KeyMissingNote, errMsg } from "@/components/patient/kit";
import { HospitalCard, NearbyHospitals } from "@/components/patient/hospitals";

/**
 * Emergency SOS for patients.
 *
 * Hold the button and speak; releasing sends the voice note (plus GPS when
 * allowed). The server triages it: emergencies are offered to the nearest
 * hospitals, and this overlay shows live progress until one accepts.
 */
type SosCtx = {
  open: () => void;
  /** Open the live status view for an emergency raised elsewhere (e.g. during a voice call). */
  showEmergency: (emergencyId: number) => void;
  beginHold: () => void;
  endHold: () => void;
  recording: boolean;
  active: Emergency | null;
};
const Ctx = createContext<SosCtx | null>(null);
export const useSos = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSos must be used inside SosProvider");
  return c;
};

const MIN_HOLD_MS = 700;
const LIVE = ["dispatching", "accepted"];

function EmergencyNumbers({ dark }: { dark?: boolean }) {
  return (
    <div className="flex gap-2" data-testid="emergency-numbers">
      {[
        { n: "108", l: "Ambulance" },
        { n: "112", l: "Emergency" },
      ].map((x) => (
        <a key={x.n} href={`tel:${x.n}`} className={cn("inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2.5 text-[13.5px] font-semibold", dark ? "bg-white text-[#c4281a]" : "bg-[#c4281a] text-white")} data-testid={`link-call-${x.n}`}>
          <Phone className="h-4 w-4" /> {x.n} <span className="font-normal opacity-80">{x.l}</span>
        </a>
      ))}
    </div>
  );
}

function useCountdown(iso?: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!iso) return 0;
  return Math.max(0, Math.round((new Date(iso).getTime() - now) / 1000));
}

function OfferRow({ o }: { o: Emergency["offers"][number] }) {
  const left = useCountdown(o.status === "pending" ? o.expiresAt : null);
  const label = { pending: `Waiting · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`, accepted: "Accepted", declined: "Busy", expired: "No answer", withdrawn: "Not needed" }[o.status];
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-3.5 py-2.5" data-testid={`row-offer-${o.organizationId}`}>
      <span className={cn("h-2 w-2 shrink-0 rounded-full", o.status === "pending" ? "bg-[#ffc83d] animate-pulse" : o.status === "accepted" ? "bg-[#7be3a4]" : "bg-white/35")} />
      <div className="min-w-0 flex-1 truncate text-[13.5px]">{o.organizationName}</div>
      {o.distanceKm != null && <span className="text-[12px] opacity-70">{o.distanceKm} km</span>}
      <span className="text-[12px] font-medium opacity-90 tabular-nums">{label}</span>
    </div>
  );
}

function LiveStatus({ e, onClose, keyMissing }: { e: Emergency; onClose: () => void; keyMissing: string[] }) {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getGetMyEmergencyQueryKey(e.id) });
    qc.invalidateQueries({ queryKey: getListMyEmergenciesQueryKey() });
  };
  const cancel = useCancelMyEmergency({ mutation: { onSuccess: refresh } });
  const dispatch = useDispatchMyEmergency({ mutation: { onSuccess: refresh } });

  if (e.status === "triaged") {
    return (
      <div className="space-y-4 text-foreground" data-testid="sos-triaged">
        <div className="rounded-3xl bg-white p-4">
          <div className="text-[12px] uppercase tracking-[0.16em] text-muted-foreground">What we heard</div>
          <div className="mt-1 text-[15px]">{e.transcript || "(no words captured)"}</div>
        </div>
        {e.triage && <TriageCard triage={e.triage} />}
        <div className="rounded-3xl bg-white p-4 text-[13.5px]">This does not look like an emergency, so it went to your hospital as a care request instead of an SOS.</div>
        <button onClick={() => dispatch.mutate({ id: e.id })} disabled={dispatch.isPending} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#c4281a] py-3.5 text-[15px] font-semibold text-white" data-testid="button-escalate-sos">
          {dispatch.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Siren className="h-4 w-4" />} It is an emergency, alert hospitals
        </button>
        {dispatch.isError && <div className="text-[12.5px] text-[#c4281a]">{errMsg(dispatch.error)}</div>}
        <div className="pt-1">
          <div className="px-1 pb-2 text-[13px] font-semibold">Or book a visit nearby</div>
          <NearbyHospitals limit={4} bookReason={e.transcript ?? undefined} elevated />
        </div>
      </div>
    );
  }

  if (e.status === "accepted" && e.acceptedHospital) {
    return (
      <div className="space-y-4" data-testid="sos-accepted">
        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex flex-col items-center text-center text-white">
          <CheckCircle2 className="h-16 w-16 text-[#7be3a4]" />
          <h2 className="mt-3 font-domine text-[26px] font-bold leading-tight">{e.acceptedHospital.name} accepted</h2>
          <p className="mt-1 text-[14px] opacity-90">Help is on the way. They have your history, allergies and medicines.</p>
        </motion.div>
        <div className="text-foreground"><HospitalCard h={e.acceptedHospital} compact /></div>
        <button onClick={onClose} className="w-full rounded-full bg-white/15 py-3 text-[14px] font-medium text-white" data-testid="button-close-sos">Close</button>
      </div>
    );
  }

  if (e.status === "dispatching") {
    const pending = e.offers.filter((o) => o.status === "pending").length;
    return (
      <div className="space-y-5 text-white" data-testid="sos-dispatching">
        <div className="relative mx-auto grid h-40 w-40 place-items-center">
          {[0, 1, 2].map((i) => (
            <motion.span key={i} className="absolute inset-0 rounded-full border-2 border-white/60" initial={{ scale: 0.5, opacity: 0.8 }} animate={{ scale: 1.25, opacity: 0 }} transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.8, ease: "easeOut" }} />
          ))}
          <div className="grid h-24 w-24 place-items-center rounded-full bg-white text-[#c4281a]"><Siren className="h-10 w-10" /></div>
        </div>
        <div className="text-center">
          <h2 className="font-domine text-[24px] font-bold leading-tight">Contacting {pending || e.contactedCount} hospital{(pending || e.contactedCount) === 1 ? "" : "s"}...</h2>
          <p className="mt-1 text-[13.5px] opacity-90">The first hospital to accept takes your case. If one is busy we move to the next nearest.</p>
          {e.location?.source === "city" && <p className="mt-1 text-[12px] opacity-80">Using your city centre. Allow location for a faster match.</p>}
        </div>
        <div className="space-y-1.5">{e.offers.map((o) => <OfferRow key={o.organizationId} o={o} />)}</div>
        {e.transcript && <div className="rounded-2xl bg-white/10 px-3.5 py-2.5 text-[13px]"><span className="opacity-70">You said: </span>{e.transcript}</div>}
        <KeyMissingNote keys={keyMissing} />
        <button onClick={() => cancel.mutate({ id: e.id })} disabled={cancel.isPending} className="w-full rounded-full bg-white/15 py-3 text-[14px] font-medium" data-testid="button-cancel-sos">
          {cancel.isPending ? "Cancelling..." : "I'm safe, cancel SOS"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-center text-white" data-testid={`sos-${e.status}`}>
      <ShieldAlert className="mx-auto h-14 w-14" />
      <h2 className="font-domine text-[24px] font-bold leading-tight">
        {e.status === "unanswered" ? "No hospital could accept in time" : e.status === "cancelled" ? "SOS cancelled" : "This emergency is closed"}
      </h2>
      <p className="text-[14px] opacity-90">{e.status === "unanswered" ? "Please call 108 for an ambulance now. Nearby hospitals are listed below." : "Hospitals have been told. Stay safe."}</p>
      {e.status === "unanswered" && <div className="text-left text-foreground"><NearbyHospitals limit={3} type="hospital" elevated /></div>}
      <button onClick={onClose} className="w-full rounded-full bg-white/15 py-3 text-[14px] font-medium" data-testid="button-close-sos">Close</button>
    </div>
  );
}

function HoldButton({ size = "lg", label }: { size?: "lg" | "sm"; label?: string }) {
  const { beginHold, endHold, recording } = useSos();
  const down = (ev: ReactPointerEvent<HTMLButtonElement>) => {
    ev.preventDefault();
    ev.currentTarget.setPointerCapture(ev.pointerId);
    beginHold();
  };
  return (
    <button
      onPointerDown={down}
      onPointerUp={endHold}
      onPointerCancel={endHold}
      onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && beginHold()}
      onKeyUp={(e) => (e.key === " " || e.key === "Enter") && endHold()}
      onContextMenu={(e) => e.preventDefault()}
      className={cn(
        "relative select-none touch-none rounded-full font-semibold text-white transition-transform [-webkit-touch-callout:none]",
        size === "lg" ? "h-44 w-44 text-[17px]" : "h-[72px] w-[72px] text-[12px]",
        recording ? "scale-95 bg-[#a31f12]" : "bg-[#e5301f] shadow-[0_18px_40px_-12px_rgba(196,40,26,0.8)]",
      )}
      aria-label="Hold to record and send an SOS"
      data-testid={size === "lg" ? "button-hold-sos" : "button-hold-sos-home"}
    >
      <span className="flex flex-col items-center gap-1">
        <Mic className={size === "lg" ? "h-9 w-9" : "h-6 w-6"} />
        {size === "lg" && (label ?? (recording ? "Listening..." : "Hold for help"))}
      </span>
    </button>
  );
}

function SosOverlay({
  phase,
  emergencyId,
  onClose,
  level,
  error,
  sendText,
  sending,
  sendErr,
  keyMissing,
  seconds,
}: {
  phase: "ready" | "recording" | "sending" | "live";
  emergencyId: number | null;
  onClose: () => void;
  level: number;
  error: string | null;
  sendText: (t: string | null) => void;
  sending: boolean;
  sendErr: string | null;
  keyMissing: string[];
  seconds: number;
}) {
  const [text, setText] = useState("");
  const live = useGetMyEmergency(emergencyId ?? 0, {
    query: {
      enabled: !!emergencyId,
      queryKey: getGetMyEmergencyQueryKey(emergencyId ?? 0),
      refetchInterval: (q) => (q.state.data && LIVE.includes(q.state.data.status) ? 5000 : false),
    },
  });
  const e = live.data;
  const calm = e?.status === "triaged";

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={cn("fixed inset-0 z-[80] overflow-y-auto", calm ? "bg-[#fdf8f4]" : e?.status === "accepted" ? "bg-[#1f6b43]" : "bg-[#b5261a]")}
      role="dialog"
      aria-modal="true"
      aria-label="Emergency SOS"
      data-testid="overlay-sos"
    >
      <div className="mx-auto flex min-h-[100dvh] max-w-[560px] flex-col px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4">
        <div className="flex items-center justify-between">
          <div className={cn("text-[12px] font-semibold uppercase tracking-[0.2em]", calm ? "text-[#c4281a]" : "text-white/85")}>PulseLine SOS</div>
          {phase !== "recording" && phase !== "sending" && (
            <button onClick={onClose} className={cn("grid h-9 w-9 place-items-center rounded-full", calm ? "bg-[#f4ece6]" : "bg-white/15 text-white")} aria-label={e && LIVE.includes(e.status) ? "Minimise, the SOS keeps running" : "Close"} data-testid="button-dismiss-sos">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="mt-3"><EmergencyNumbers dark={!calm} /></div>

        <div className="flex flex-1 flex-col justify-center py-6">
          {phase === "live" && e ? (
            <LiveStatus e={e} onClose={onClose} keyMissing={keyMissing} />
          ) : phase === "live" ? (
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-white" />
          ) : phase === "sending" || sending ? (
            <div className="text-center text-white" data-testid="sos-sending">
              <Loader2 className="mx-auto h-10 w-10 animate-spin" />
              <h2 className="mt-4 font-domine text-[24px] font-bold">Checking how serious this is</h2>
              <p className="mt-1 text-[14px] opacity-90">Safety rules run first. Hospitals are alerted right away if it is serious.</p>
            </div>
          ) : (
            <div className="flex flex-col items-center text-center text-white">
              <div className="relative grid place-items-center">
                {phase === "recording" && (
                  <motion.span className="absolute h-44 w-44 rounded-full bg-white/25" animate={{ scale: 1 + level * 0.6 }} transition={{ type: "spring", stiffness: 300, damping: 20 }} />
                )}
                <HoldButton />
              </div>
              <h2 className="mt-6 font-domine text-[24px] font-bold leading-tight">{phase === "recording" ? `Listening... ${seconds}s` : "Hold and say what is happening"}</h2>
              <p className="mt-1 text-[14px] opacity-90">{phase === "recording" ? "Release to send." : "Release to send. Your voice note goes to the hospital as well."}</p>
              {error && <p className="mt-3 rounded-2xl bg-white/15 px-3 py-2 text-[13px]">{error}</p>}
              {sendErr && <p className="mt-3 rounded-2xl bg-white px-3 py-2 text-[13px] text-[#c4281a]">{sendErr}</p>}
              {phase === "ready" && (
                <div className="mt-6 w-full space-y-2">
                  <div className="flex items-center gap-2 rounded-full bg-white p-1.5 pl-4">
                    <input value={text} onChange={(ev) => setText(ev.target.value)} placeholder="Or type: chest pain, can't breathe..." className="min-w-0 flex-1 bg-transparent text-[14.5px] text-foreground placeholder:text-[#b9aaa2] focus:outline-none" data-testid="input-sos-text" />
                    <button onClick={() => text.trim() && sendText(text.trim())} disabled={!text.trim()} className="grid h-10 w-10 place-items-center rounded-full bg-[#c4281a] text-white disabled:opacity-40" aria-label="Send" data-testid="button-send-sos-text">
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                  <button onClick={() => sendText(null)} className="text-[13px] underline opacity-90" data-testid="button-sos-no-voice">Can&apos;t speak? Send SOS without words</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

export function SosProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const rec = useRecorder();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<"ready" | "recording" | "sending" | "live">("ready");
  const [emergencyId, setEmergencyId] = useState<number | null>(null);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [keyMissing, setKeyMissing] = useState<string[]>([]);
  const [seconds, setSeconds] = useState(0);
  const holdStart = useRef<number | null>(null);
  const posRef = useRef<Promise<{ latitude: number; longitude: number } | null> | null>(null);

  const list = useListMyEmergencies({ query: { queryKey: getListMyEmergenciesQueryKey(), refetchInterval: 20000 } });
  const active = useMemo(() => (list.data ?? []).find((x) => LIVE.includes(x.status) && Date.now() - new Date(x.createdAt).getTime() < 6 * 3600_000) ?? null, [list.data]);

  useRealtime("patient", (ev) => {
    if (!ev.type.startsWith("emergency")) return;
    qc.invalidateQueries({ queryKey: getListMyEmergenciesQueryKey() });
    if (ev.emergencyId) qc.invalidateQueries({ queryKey: getGetMyEmergencyQueryKey(ev.emergencyId) });
  });

  useEffect(() => {
    if (phase !== "recording") return;
    setSeconds(0);
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  const raise = useRaiseSos({
    mutation: {
      onSuccess: (r) => {
        setEmergencyId(r.emergency.id);
        setKeyMissing(r.keyMissing);
        qc.setQueryData(getGetMyEmergencyQueryKey(r.emergency.id), r.emergency);
        qc.invalidateQueries({ queryKey: getListMyEmergenciesQueryKey() });
        qc.invalidateQueries({ queryKey: getListMyCareRequestsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
        setPhase("live");
      },
      onError: (e) => {
        setSendErr(`${errMsg(e)} Call 108 if you need help now.`);
        setPhase("ready");
      },
    },
  });

  const locate = () => {
    posRef.current ??= getPosition(4000);
  };

  const send = useCallback(
    async (audio: Blob | null, text: string | null) => {
      setSendErr(null);
      setPhase("sending");
      const pos = await (posRef.current ?? Promise.resolve(null));
      raise.mutate({ data: { audio: audio ?? undefined, text: text ?? undefined, latitude: pos?.latitude, longitude: pos?.longitude } });
    },
    [raise],
  );

  const openOverlay = useCallback(() => {
    if (active) {
      setEmergencyId(active.id);
      setPhase("live");
    } else if (phase === "live") {
      setPhase("ready");
      setEmergencyId(null);
    }
    posRef.current = null;
    locate();
    setOpen(true);
  }, [active, phase]);

  const showEmergency = useCallback(
    (id: number) => {
      setEmergencyId(id);
      setSendErr(null);
      setPhase("live");
      setOpen(true);
      qc.invalidateQueries({ queryKey: getListMyEmergenciesQueryKey() });
      qc.invalidateQueries({ queryKey: getGetMyEmergencyQueryKey(id) });
    },
    [qc],
  );

  const beginHold = useCallback(() => {
    if (rec.recording || phase === "sending") return;
    if (!open || phase === "live") {
      setEmergencyId(null);
      posRef.current = null;
      setOpen(true);
    }
    locate();
    setSendErr(null);
    holdStart.current = Date.now();
    setPhase("recording");
    void rec.start();
  }, [open, phase, rec]);

  const endHold = useCallback(async () => {
    if (holdStart.current == null) return;
    const held = Date.now() - holdStart.current;
    holdStart.current = null;
    const blob = await rec.stop();
    if (held < MIN_HOLD_MS) {
      setPhase("ready");
      setSendErr("Keep holding while you speak, then let go.");
      return;
    }
    if (!blob) {
      setPhase("ready");
      return;
    }
    await send(blob, null);
  }, [rec, send]);

  // Deep link (/app?sos=1), e.g. from a home-screen shortcut.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current || list.isLoading || typeof window === "undefined") return;
    deepLinked.current = true;
    if (new URLSearchParams(window.location.search).get("sos") === "1") openOverlay();
  }, [list.isLoading, openOverlay]);

  // Microphone blocked: fall back to the ready screen (typing / no-words SOS).
  useEffect(() => {
    if (rec.error && phase === "recording") {
      holdStart.current = null;
      setPhase("ready");
    }
  }, [rec.error, phase]);

  const close = () => {
    if (rec.recording) void rec.stop();
    setOpen(false);
    setPhase("ready");
    setEmergencyId(null);
    setSendErr(null);
  };

  const value = useMemo<SosCtx>(() => ({ open: openOverlay, showEmergency, beginHold, endHold, recording: rec.recording, active }), [openOverlay, showEmergency, beginHold, endHold, rec.recording, active]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <AnimatePresence>
        {open && (
          <SosOverlay
            phase={phase}
            emergencyId={emergencyId}
            onClose={close}
            level={rec.level}
            error={rec.error}
            sendText={(t) => void send(null, t)}
            sending={raise.isPending}
            sendErr={sendErr}
            keyMissing={keyMissing}
            seconds={seconds}
          />
        )}
      </AnimatePresence>
    </Ctx.Provider>
  );
}

/** Persistent entry in the app header. Pulses while an SOS is live. */
export function SosHeaderButton() {
  const { open, active } = useSos();
  return (
    <button
      onClick={open}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[12.5px] font-bold tracking-wide text-white",
        active ? (active.status === "accepted" ? "bg-[#1f7a43]" : "bg-[#c4281a] animate-pulse") : "bg-[#e5301f]",
      )}
      data-testid="button-sos-header"
    >
      <Siren className="h-4 w-4" />
      {active ? (active.status === "accepted" ? "Help coming" : "SOS live") : "SOS"}
    </button>
  );
}

/** Home-screen card: hold the button right here to start an SOS. */
export function SosHomeCard() {
  const { active, open } = useSos();
  return (
    <div className="flex items-center gap-4 rounded-[28px] bg-[linear-gradient(135deg,#fff1ee,#ffe3dc)] border border-[#ffd6cc] p-4" data-testid="card-sos-home">
      <HoldButton size="sm" />
      <div className="min-w-0 flex-1">
        <div className="font-domine text-[18px] font-bold leading-tight text-[#8f1d12]">{active ? "Your SOS is live" : "Need help now?"}</div>
        <div className="mt-0.5 text-[12.5px] text-[#8f1d12]/80">
          {active ? "Tap to see which hospital is responding." : "Hold the button and speak. Nearby hospitals are alerted if it's serious."}
        </div>
        {active && (
          <button onClick={open} className="mt-1.5 text-[12.5px] font-semibold text-[#c4281a] underline" data-testid="button-open-active-sos">Open live status</button>
        )}
      </div>
    </div>
  );
}
