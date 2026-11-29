"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { format, parseISO } from "date-fns";
import { CalendarCheck, Keyboard, Loader2, Mic, MicOff, Phone, PhoneOff, Radio, RotateCcw, Siren } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgentState, CallCard, CallItem, useVoiceCall } from "@/lib/voiceCall";
import { HospitalCard } from "@/components/patient/hospitals";
import { PillButton } from "@/components/patient/kit";
import { ActionCard, TriageCard } from "@/components/ai/parts";

type Call = ReturnType<typeof useVoiceCall>;

const STATE_LABEL: Record<AgentState, string> = { listening: "Listening", thinking: "Thinking", speaking: "Speaking" };

/** The orb: breathes while listening (follows your voice), spins up while thinking, pulses with the agent's voice. */
export function CallOrb({ state, levels, size = 176, connecting }: { state: AgentState; levels: Call["levels"]; size?: number; connecting?: boolean }) {
  const core = useRef<HTMLDivElement>(null);
  const halo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let smooth = 0;
    const tick = () => {
      const l = levels();
      const target = state === "speaking" ? l.out : state === "listening" ? l.mic : 0;
      smooth += (target - smooth) * 0.25;
      if (core.current) core.current.style.transform = `scale(${1 + smooth * 0.18})`;
      if (halo.current) halo.current.style.transform = `scale(${1 + smooth * 0.55})`;
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [levels, state]);

  const tone =
    state === "speaking"
      ? "radial-gradient(circle at 35% 30%,#ff8a6a,#f53b2a 55%,#c71f12)"
      : state === "thinking"
        ? "radial-gradient(circle at 35% 30%,#ffe39a,#ffc83d 50%,#f08a1c)"
        : "radial-gradient(circle at 35% 30%,#ffb19c,#f5634f 55%,#d8321f)";

  return (
    <div className="relative grid place-items-center" style={{ width: size * 1.6, height: size * 1.6 }} aria-hidden>
      <div ref={halo} className="absolute rounded-full transition-colors duration-500" style={{ width: size * 1.25, height: size * 1.25, background: state === "thinking" ? "radial-gradient(circle,#ffd86a55,transparent 70%)" : "radial-gradient(circle,#ff8a6a55,transparent 70%)" }} />
      {[0, 1].map((i) => (
        <motion.span
          key={i}
          className="absolute rounded-full border border-[#f53b2a]/25"
          style={{ width: size, height: size }}
          animate={connecting || state === "thinking" ? { scale: [1, 1.5], opacity: [0.6, 0] } : { scale: [1, 1.18 + i * 0.1], opacity: [0.35, 0] }}
          transition={{ repeat: Infinity, duration: connecting || state === "thinking" ? 1.2 : 2.6, delay: i * 0.6, ease: "easeOut" }}
        />
      ))}
      <motion.div
        animate={state === "thinking" ? { rotate: 360 } : { rotate: 0 }}
        transition={state === "thinking" ? { repeat: Infinity, duration: 2.4, ease: "linear" } : { duration: 0.4 }}
        className="relative rounded-full"
        style={{ width: size, height: size }}
      >
        <div
          ref={core}
          className="h-full w-full rounded-full shadow-[0_30px_60px_-20px_rgba(245,59,42,0.75),inset_0_-12px_30px_rgba(0,0,0,0.14)] transition-[background] duration-500"
          style={{ background: tone }}
        />
      </motion.div>
      <div className="pointer-events-none absolute grid place-items-center text-white">
        {connecting ? <Loader2 className="h-9 w-9 animate-spin" /> : state === "listening" ? <Mic className="h-9 w-9" /> : state === "speaking" ? <Radio className="h-9 w-9" /> : null}
      </div>
    </div>
  );
}

function AppointmentCard({ a }: { a: Extract<CallCard, { kind: "appointment" }>["appointment"] }) {
  return (
    <div className="rounded-3xl bg-[#e9f6ee] border border-[#cfe9d9] p-4" data-testid={`card-call-appointment-${a.id}`}>
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-[#1f7a43]"><CalendarCheck className="h-5 w-5" /></div>
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-[0.18em] text-[#1f6b3f]">Visit requested</div>
          <div className="font-domine font-bold text-[15px] leading-snug">{a.organizationName}</div>
          <div className="text-[13px] text-[#3d5a47]">{format(parseISO(a.startsAt), "EEE d MMM, h:mm a")}{a.reason ? ` · ${a.reason}` : ""}</div>
          <div className="mt-1 text-[12px] text-[#3d5a47]">The hospital will confirm it. You&apos;ll see it under Care.</div>
        </div>
      </div>
    </div>
  );
}

function CardView({ card, onDecided, onOpenEmergency }: { card: CallCard; onDecided: Call["actionDecided"]; onOpenEmergency: (id: number) => void }) {
  switch (card.kind) {
    case "action":
      return <ActionCard key={`${card.action.id}-${card.action.status}`} action={card.action} onDecided={onDecided} />;
    case "triage":
      return <TriageCard triage={card.triage} />;
    case "appointment":
      return <AppointmentCard a={card.appointment} />;
    case "hospitals":
      return (
        <div className="space-y-2" data-testid="card-call-hospitals">
          <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground px-1">Nearby{card.locationSource === "gps" ? " you" : ""}</div>
          {card.hospitals.length ? card.hospitals.slice(0, 3).map((h) => <HospitalCard key={h.id} h={h} compact />) : <div className="rounded-2xl bg-white border border-[#f1e4dc] p-3 text-[13px] text-muted-foreground">No hospitals found nearby.</div>}
        </div>
      );
    case "emergency":
      return (
        <button onClick={() => onOpenEmergency(card.emergencyId)} className="flex w-full items-center gap-3 rounded-3xl bg-[#b5261a] p-4 text-left text-white" data-testid="card-call-emergency">
          <Siren className="h-6 w-6 shrink-0 animate-pulse" />
          <div className="min-w-0 flex-1">
            <div className="font-bold text-[15px]">SOS raised</div>
            <div className="text-[12.5px] text-white/85">{card.hospitalsContacted} hospital{card.hospitalsContacted === 1 ? "" : "s"} alerted · tap for live status</div>
          </div>
        </button>
      );
  }
}

function Timer({ since }: { since: number | null }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (!since) return <span>Connecting</span>;
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return <span className="tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>;
}

function Line({ item }: { item: Extract<CallItem, { type: "line" }> }) {
  if (item.screen) return <div className="text-center text-[11.5px] text-muted-foreground">{item.text.replace(/^\(|\)$/g, "")}</div>;
  return (
    <div className={cn("flex", item.role === "user" ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[85%] text-[14.5px] leading-relaxed",
          item.role === "user" ? "rounded-[22px] rounded-br-md bg-[#f53b2a] px-4 py-2.5 text-white" : "rounded-[22px] rounded-bl-md bg-white border border-[#f1e4dc] px-4 py-2.5 text-[#231f24]",
        )}
      >
        {item.text}
      </div>
    </div>
  );
}

/** Full-screen live call. Sits under the SOS overlay (z-80) so an emergency can take over. */
export function CallScreen({ call, onSwitchToText, onFallback, onOpenEmergency }: { call: Call; onSwitchToText: () => void; onFallback: () => void; onOpenEmergency: (id: number) => void }) {
  const endRef = useRef<HTMLDivElement>(null);
  const connecting = call.status === "connecting";
  const failed = call.status === "failed";
  const hasItems = call.items.length > 0;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [call.items]);

  const label = connecting ? "Connecting" : call.tool ? call.tool : call.muted ? "Muted" : STATE_LABEL[call.agentState];

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ type: "spring", stiffness: 260, damping: 30 }}
      className="fixed inset-0 z-[70] bg-[#fdf8f4]"
      role="dialog"
      aria-modal="true"
      aria-label="Live call with PulseLine"
      data-testid="overlay-call"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_18%,#ffe7c2_0,transparent_45%),radial-gradient(circle_at_85%_90%,#ffd9d2_0,transparent_40%)]" />
      <div className="relative mx-auto flex h-[100dvh] max-w-[560px] flex-col px-4 pt-[max(14px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/80 border border-[#f1e4dc] px-3 py-1.5 text-[12px] font-medium text-[#231f24]">
            <span className={cn("h-2 w-2 rounded-full", call.status === "live" ? "bg-[#1f9d55] animate-pulse" : failed ? "bg-[#c4281a]" : "bg-[#ffc83d]")} />
            PulseLine call · <Timer since={call.startedAt} />
          </div>
          {call.model && <span className="truncate rounded-full bg-[#f4e9e2] px-2.5 py-1 text-[10.5px] text-[#7d7177]" data-testid="text-call-model">{call.model.replace(/^groq\/openai\//, "groq/")}</span>}
        </div>

        <div className={cn("flex flex-col items-center transition-all duration-500", hasItems ? "pt-1" : "flex-1 justify-center")}>
          <CallOrb state={call.agentState} levels={call.levels} size={hasItems ? 92 : 168} connecting={connecting} />
          <div className={cn("font-righteous text-[#231f24]", hasItems ? "-mt-3 text-base" : "-mt-2 text-2xl")} data-testid="text-call-state">
            {label}
            {(connecting || call.tool || call.agentState === "thinking") && "…"}
          </div>
          {!hasItems && !failed && <p className="mt-1 max-w-xs text-center text-[13px] text-muted-foreground">Just talk, in English or Hindi. You can interrupt anytime.</p>}
        </div>

        {failed ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center" data-testid="state-call-failed">
            <div className="max-w-sm rounded-3xl bg-white border border-[#f1e4dc] p-5">
              <div className="font-domine text-lg font-bold">The call didn&apos;t connect</div>
              <p className="mt-1 text-[13.5px] text-muted-foreground">{call.error?.message ?? "Something went wrong."}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {call.error?.code !== "key_missing" && call.error?.code !== "mic_blocked" && (
                  <PillButton variant="ink" onClick={() => void call.start()} testId="button-call-retry"><RotateCcw className="h-4 w-4" /> Try again</PillButton>
                )}
                {call.error?.code !== "mic_blocked" && (
                  <PillButton variant="soft" onClick={onFallback} testId="button-call-fallback"><Mic className="h-4 w-4" /> Record &amp; send instead</PillButton>
                )}
                <PillButton variant="ghost" onClick={onSwitchToText} testId="button-call-type"><Keyboard className="h-4 w-4" /> Type instead</PillButton>
              </div>
            </div>
          </div>
        ) : (
          <div className={cn("min-h-0 overflow-y-auto overscroll-contain", hasItems ? "flex-1 mt-2" : "")} data-testid="list-call-transcript">
            <div className="space-y-3 py-2">
              <AnimatePresence initial={false}>
                {call.items.map((it) => (
                  <motion.div key={it.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} layout="position">
                    {it.type === "line" ? <Line item={it} /> : <CardView card={it.card} onDecided={call.actionDecided} onOpenEmergency={onOpenEmergency} />}
                  </motion.div>
                ))}
              </AnimatePresence>
              {call.notice && <div className="text-center text-[12px] text-[#7a5a00]">{call.notice}</div>}
              <div ref={endRef} />
            </div>
          </div>
        )}

        {!failed && (
          <div className="mt-3 flex items-center justify-center gap-5" data-testid="bar-call-controls">
            <CallButton label={call.muted ? "Unmute" : "Mute"} onClick={call.toggleMute} active={call.muted} testId="button-call-mute">
              {call.muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
            </CallButton>
            <div className="flex flex-col items-center gap-1">
              <motion.button whileTap={{ scale: 0.92 }} onClick={call.end} className="grid h-[72px] w-[72px] place-items-center rounded-full bg-[#e5301f] text-white shadow-[0_18px_40px_-14px_rgba(229,48,31,0.9)]" aria-label="End call" data-testid="button-call-end">
                <PhoneOff className="h-7 w-7" />
              </motion.button>
              <span className="text-[11.5px] text-muted-foreground">End</span>
            </div>
            <CallButton label="Type" onClick={onSwitchToText} testId="button-call-text">
              <Keyboard className="h-6 w-6" />
            </CallButton>
          </div>
        )}
      </div>
    </motion.div>
  );
}

function CallButton({ children, label, onClick, active, testId }: { children: React.ReactNode; label: string; onClick: () => void; active?: boolean; testId: string }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <motion.button whileTap={{ scale: 0.92 }} onClick={onClick} className={cn("grid h-14 w-14 place-items-center rounded-full border", active ? "bg-[#231f24] border-[#231f24] text-white" : "bg-white border-[#efe2da] text-[#231f24]")} aria-label={label} aria-pressed={active} data-testid={testId}>
        {children}
      </motion.button>
      <span className="text-[11.5px] text-muted-foreground">{label}</span>
    </div>
  );
}

/** Voice tab landing: one big "Call PulseLine" button. */
export function CallLanding({ onCall, keyMissing, checking, onFallback, onType, lastCall }: { onCall: () => void; keyMissing: boolean; checking: boolean; onFallback: () => void; onType: () => void; lastCall: { conversationId: number; onOpen: () => void } | null }) {
  return (
    <div className="flex flex-col items-center pt-4">
      <div className="relative grid h-[260px] w-[260px] place-items-center">
        {[0, 1, 2].map((i) => (
          <motion.span key={i} className="absolute rounded-full" style={{ inset: i * 24, background: i === 0 ? "radial-gradient(circle,#ffe39a55,#ffc83d22 60%,transparent 70%)" : i === 1 ? "radial-gradient(circle,#ff8a6a44,transparent 70%)" : "transparent" }} animate={{ scale: [1, 1.04, 1] }} transition={{ repeat: Infinity, duration: 3.2, delay: i * 0.25 }} />
        ))}
        <motion.button
          whileTap={{ scale: 0.92 }}
          onClick={onCall}
          disabled={keyMissing || checking}
          className="relative grid h-36 w-36 place-items-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#ff8a6a,#f53b2a_55%,#c71f12)] text-white shadow-[0_30px_60px_-20px_rgba(245,59,42,0.8),inset_0_-10px_30px_rgba(0,0,0,0.15)] disabled:grayscale-[0.6] disabled:opacity-70"
          aria-label="Call PulseLine"
          data-testid="button-call-start"
        >
          <Phone className="h-12 w-12" />
        </motion.button>
      </div>
      <div className="font-righteous text-xl text-[#231f24] -mt-2" data-testid="text-call-landing">{keyMissing ? "Voice key not set" : "Call PulseLine"}</div>
      <p className="mt-1 max-w-xs text-center text-[13px] text-muted-foreground">
        {keyMissing
          ? "Live calls need a speech key (DEEPGRAM_API_KEY). Typing works fully in the meantime."
          : "Talk like a phone call, in English or Hindi. PulseLine listens, asks follow-ups and can book, remind or get help while you talk."}
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {keyMissing ? (
          <PillButton variant="ink" onClick={onType} testId="button-switch-typing"><Keyboard className="h-4 w-4" /> Switch to typing</PillButton>
        ) : (
          <button onClick={onFallback} className="text-[12.5px] text-muted-foreground underline underline-offset-4" data-testid="button-record-send">Prefer to record and send a voice note?</button>
        )}
      </div>
      {lastCall && (
        <button onClick={lastCall.onOpen} className="mt-6 inline-flex items-center gap-2 rounded-full bg-white border border-[#f1e4dc] px-4 py-2 text-[13px]" data-testid="button-open-last-call">
          <Phone className="h-3.5 w-3.5 text-[#f53b2a]" /> Call saved · open transcript
        </button>
      )}
    </div>
  );
}
