"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BellRing, Check, MapPin, Phone, Siren, Volume2, VolumeX, X } from "lucide-react";
import {
  getListOrgAppointmentsQueryKey,
  getListOrgEmergenciesQueryKey,
  useAcceptEmergencyOffer,
  useDeclineEmergencyOffer,
  useListOrgEmergencies,
  type EmergencyOffer,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/lib/realtime";
import { Pill, btn, errMsg, field, urgencyTone } from "@/components/org/kit";

/**
 * Siren generated with Web Audio (no asset). Browsers only allow audio after a
 * user gesture, so the context is created/resumed on the first click and the
 * "Enable alert sound" prompt stays visible until that happens.
 */
function useSiren() {
  const ctxRef = useRef<AudioContext | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const [unlocked, setUnlocked] = useState(false);

  const ensure = useCallback(async () => {
    if (typeof window === "undefined") return false;
    ctxRef.current ??= new AudioContext();
    if (ctxRef.current.state === "suspended") await ctxRef.current.resume().catch(() => undefined);
    const ok = ctxRef.current.state === "running";
    setUnlocked(ok);
    return ok;
  }, []);

  useEffect(() => {
    const unlock = () => void ensure();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [ensure]);

  const start = useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx || ctx.state !== "running" || stopRef.current) return;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = "square";
    osc.connect(gain);
    osc.start();
    let alive = true;
    // Two-tone wail: 0.9 s up, 0.9 s down, 0.4 s pause; repeats.
    const cycle = () => {
      if (!alive) return;
      const t = ctx.currentTime;
      osc.frequency.cancelScheduledValues(t);
      osc.frequency.setValueAtTime(650, t);
      osc.frequency.linearRampToValueAtTime(1350, t + 0.9);
      osc.frequency.linearRampToValueAtTime(650, t + 1.8);
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.35, t + 0.05);
      gain.gain.setValueAtTime(0.35, t + 1.75);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.85);
    };
    cycle();
    const timer = setInterval(cycle, 2200);
    stopRef.current = () => {
      alive = false;
      clearInterval(timer);
      try {
        osc.stop();
      } catch {
        /* already stopped */
      }
      osc.disconnect();
      gain.disconnect();
      stopRef.current = null;
    };
  }, []);

  const stop = useCallback(() => stopRef.current?.(), []);
  useEffect(() => stop, [stop]);
  return { unlocked, ensure, start, stop };
}

function useSecondsLeft(iso: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000));
}

export function PatientFacts({ o }: { o: EmergencyOffer }) {
  const p = o.patient;
  const rows: [string, string][] = [
    ["Conditions", p.conditions.join(", ") || "None recorded"],
    ["Allergies", p.allergies.join(", ") || "None recorded"],
    ["Medicines", p.medications.join(", ") || "None recorded"],
  ];
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {rows.map(([k, v]) => (
        <div key={k} className={cn("rounded-2xl border p-3", k === "Allergies" && p.allergies.length ? "border-[#ffc9bf] bg-[#fff1ee]" : "border-[#f1e3da] bg-white")}>
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{k}</div>
          <div className="mt-1 text-[13.5px] leading-snug">{v}</div>
        </div>
      ))}
    </div>
  );
}

function OfferAlert({ o, onDone, queueCount }: { o: EmergencyOffer; onDone: () => void; queueCount: number }) {
  const qc = useQueryClient();
  const left = useSecondsLeft(o.expiresAt);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getListOrgEmergenciesQueryKey({ scope: "active" }) });
    qc.invalidateQueries({ queryKey: getListOrgEmergenciesQueryKey() });
  };
  const accept = useAcceptEmergencyOffer({ mutation: { onSuccess: () => { refresh(); onDone(); }, onError: (e) => { setErr(errMsg(e)); refresh(); } } });
  const decline = useDeclineEmergencyOffer({ mutation: { onSuccess: () => { refresh(); onDone(); }, onError: (e) => { setErr(errMsg(e)); refresh(); } } });
  const p = o.patient;
  const t = o.emergency.triage;
  const pct = Math.min(100, (left / 120) * 100);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      className="relative w-full max-w-3xl overflow-hidden rounded-[28px] bg-[#fffaf7] shadow-[0_40px_120px_-20px_rgba(120,10,0,0.6)]"
      data-testid={`alert-emergency-${o.offerId}`}
    >
      <div className="relative bg-[#c4281a] px-6 py-5 text-white">
        <motion.div className="absolute inset-0 bg-[#ff4a35]" animate={{ opacity: [0, 0.55, 0] }} transition={{ duration: 1.1, repeat: Infinity }} />
        <div className="relative flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.22em]"><Siren className="h-4 w-4" /> Emergency SOS{queueCount > 1 ? ` · ${queueCount} waiting` : ""}</div>
            <h2 className="mt-1 font-domine text-[28px] font-bold leading-tight">
              {p.name}{" "}
              <span className="ml-1 font-sans text-[16px] font-normal opacity-90">{[p.age != null ? `${p.age}y` : null, p.gender, p.bloodGroup ? `Blood ${p.bloodGroup}` : null].filter(Boolean).join(" · ")}</span>
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] opacity-95">
              {o.distanceKm != null && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{o.distanceKm} km away</span>}
              {p.phone && <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 underline"><Phone className="h-3.5 w-3.5" />{p.phone}</a>}
              <span>Pulse ID {p.pulseId}</span>
            </div>
          </div>
          <div className="text-right">
            <div className="font-domine text-[40px] font-bold leading-none tabular-nums" data-testid="text-countdown">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</div>
            <div className="text-[11px] uppercase tracking-[0.18em] opacity-85">to respond</div>
          </div>
        </div>
        <div className="relative mt-4 h-1.5 overflow-hidden rounded-full bg-white/25"><div className="h-full rounded-full bg-white transition-[width] duration-500" style={{ width: `${pct}%` }} /></div>
      </div>

      <div className="max-h-[56dvh] space-y-4 overflow-y-auto px-6 py-5">
        <div className="flex flex-wrap items-center gap-2">
          {t && <Pill tone={urgencyTone(t.urgency)}>{t.urgency}</Pill>}
          {t?.redFlags.map((f) => <Pill key={f} tone="red">{f}</Pill>)}
        </div>
        <div>
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Patient said</div>
          <div className="mt-1 text-[17px] leading-snug" data-testid="text-emergency-transcript">{o.emergency.transcript ? `"${o.emergency.transcript}"` : "SOS pressed. No words were captured; listen to the recording."}</div>
        </div>
        {o.emergency.hasAudio && (
          <audio controls preload="none" src={`/api/org/emergencies/${o.emergency.id}/audio`} className="w-full" data-testid="audio-emergency" />
        )}
        {o.emergency.aiBrief && (
          <div className="rounded-2xl bg-[#fff4e8] p-3.5 text-[13.5px] leading-relaxed"><div className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#8a5a00]">Brief</div>{o.emergency.aiBrief}</div>
        )}
        <PatientFacts o={o} />
        {o.location && (
          <a href={o.location.mapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#c4281a] underline">
            <MapPin className="h-4 w-4" /> Patient location ({o.location.source === "gps" ? "live GPS" : o.location.source === "home" ? "home pin" : o.location.source === "profile" ? "last known" : "city centre"})
          </a>
        )}
        {err && <div className="rounded-xl bg-[#ffe5df] px-3 py-2 text-[13px] text-[#8f1d12]">{err}</div>}
      </div>

      <div className="border-t border-[#f1e3da] bg-white px-6 py-4">
        {declining ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional): ICU full, no cardiologist..." className={field} data-testid="input-decline-reason" />
            <button onClick={() => decline.mutate({ id: o.offerId, data: reason.trim() ? { reason: reason.trim() } : {} })} disabled={decline.isPending} className={btn.ghost} data-testid="button-confirm-decline">Decline</button>
            <button onClick={() => setDeclining(false)} className={btn.ghost}>Back</button>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <button onClick={() => accept.mutate({ id: o.offerId })} disabled={accept.isPending || left === 0} className="inline-flex flex-[2] items-center justify-center gap-2 rounded-full bg-[#1f7a43] px-5 py-3.5 text-[16px] font-semibold text-white transition hover:bg-[#186638] disabled:opacity-50" data-testid="button-accept-emergency">
              <Check className="h-5 w-5" /> {accept.isPending ? "Accepting..." : "Accept, we'll take this patient"}
            </button>
            <button onClick={() => setDeclining(true)} className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-[#efd9cd] bg-white px-5 py-3.5 text-[15px] font-medium" data-testid="button-decline-emergency">
              <X className="h-4 w-4" /> Can&apos;t take it
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}

/**
 * Global layer in the hospital portal: whenever this hospital holds a pending
 * emergency offer, a full-screen alert with a looping siren appears on every
 * page until someone accepts or declines (or the 2 minutes run out).
 */
export function EmergencyAlertLayer({ enabled }: { enabled: boolean }) {
  const qc = useQueryClient();
  const siren = useSiren();
  const [muted, setMuted] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const active = useListOrgEmergencies(
    { scope: "active" },
    { query: { enabled, queryKey: getListOrgEmergenciesQueryKey({ scope: "active" }), refetchInterval: 8000, refetchIntervalInBackground: true } },
  );
  const { connected } = useRealtime(
    "org",
    (ev) => {
      if (ev.type.startsWith("emergency")) {
        qc.invalidateQueries({ queryKey: getListOrgEmergenciesQueryKey({ scope: "active" }) });
        qc.invalidateQueries({ queryKey: getListOrgEmergenciesQueryKey() });
        if (ev.type === "emergency.withdrawn") setToast("Another hospital accepted that emergency.");
        if (ev.type === "emergency.cancelled") setToast("The patient cancelled their SOS.");
      }
      if (ev.type.startsWith("appointment")) qc.invalidateQueries({ queryKey: getListOrgAppointmentsQueryKey() });
    },
    enabled,
  );

  const pending = (active.data ?? []).filter((o) => o.status === "pending" && new Date(o.expiresAt).getTime() > Date.now());
  const current = pending[0];

  useEffect(() => {
    if (current && !muted && siren.unlocked) siren.start();
    else siren.stop();
  }, [current, muted, siren]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (current && typeof document !== "undefined") {
      const prev = document.title;
      document.title = "SOS - PulseLine";
      return () => {
        document.title = prev;
      };
    }
  }, [current]);

  if (!enabled) return null;

  return (
    <>
      {!siren.unlocked && (
        <button onClick={() => void siren.ensure()} className="fixed bottom-4 right-4 z-[70] inline-flex items-center gap-2 rounded-full bg-[#231f24] px-4 py-2.5 text-[13px] font-medium text-white shadow-lg" data-testid="button-enable-sound">
          <BellRing className="h-4 w-4 text-[#ffc83d]" /> Enable emergency alert sound
        </button>
      )}
      {siren.unlocked && !connected && (
        <div className="fixed bottom-4 right-4 z-[70] rounded-full bg-white px-3 py-1.5 text-[12px] text-muted-foreground shadow" data-testid="status-realtime-offline">Live alerts reconnecting, checking every few seconds</div>
      )}
      <AnimatePresence>
        {current && (
          <motion.div key="sos-layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[90] grid place-items-center bg-[#3a0904]/70 p-4 backdrop-blur-sm" data-testid="layer-emergency">
            <div className="absolute right-4 top-4 flex gap-2">
              {siren.unlocked ? (
                <button onClick={() => setMuted((m) => !m)} className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-[12.5px] font-medium" data-testid="button-mute-siren">
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />} {muted ? "Unmute" : "Mute"}
                </button>
              ) : (
                <button onClick={() => void siren.ensure()} className="inline-flex items-center gap-1.5 rounded-full bg-[#ffc83d] px-3 py-1.5 text-[12.5px] font-semibold text-[#3d2400]" data-testid="button-enable-sound-alert">
                  <BellRing className="h-4 w-4" /> Turn on alarm sound
                </button>
              )}
              <Link href="/org/emergencies" className="rounded-full bg-white/90 px-3 py-1.5 text-[12.5px] font-medium">All emergencies</Link>
            </div>
            <OfferAlert key={current.offerId} o={current} queueCount={pending.length} onDone={() => undefined} />
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="fixed bottom-16 left-1/2 z-[95] -translate-x-1/2 inline-flex items-center gap-2 rounded-full bg-[#231f24] px-4 py-2.5 text-[13px] text-white shadow-lg">
            <AlertTriangle className="h-4 w-4 text-[#ffc83d]" /> {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
