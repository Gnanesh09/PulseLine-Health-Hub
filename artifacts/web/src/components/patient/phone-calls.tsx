"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNowStrict, parseISO } from "date-fns";
import { CalendarClock, ChevronRight, Loader2, PhoneCall, PhoneIncoming, PhoneMissed, PhoneOff, X } from "lucide-react";
import {
  getGetPhoneCallQueryKey,
  getListPhoneCallsQueryKey,
  useCancelPhoneCall,
  useCreatePhoneCall,
  useGetCallSetup,
  useListPhoneCalls,
  type PhoneCall as PhoneCallDto,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/lib/realtime";
import { useToast } from "@/hooks/use-toast";
import { BottomSheet, Field, PillButton, Shimmer, errMsg, fieldCls } from "@/components/patient/kit";

/* Real phone calls: PulseLine's AI care agent rings the patient's own phone (Bolna). */

export const CALL_LANGS = [
  { code: "en", label: "English" },
  { code: "hi", label: "Hindi" },
  { code: "ta", label: "Tamil" },
  { code: "te", label: "Telugu" },
  { code: "kn", label: "Kannada" },
  { code: "ml", label: "Malayalam" },
  { code: "mr", label: "Marathi" },
  { code: "bn", label: "Bengali" },
  { code: "gu", label: "Gujarati" },
];

const OPEN_PHASES = new Set(["connecting", "ringing", "live"]);

export const PHASE_COPY: Record<string, { label: string; tone: string }> = {
  scheduled: { label: "Scheduled", tone: "bg-[#eef4ff] text-[#2f5bb7]" },
  connecting: { label: "Connecting", tone: "bg-warn-soft text-warn" },
  ringing: { label: "Ringing your phone", tone: "bg-warn-soft text-warn" },
  live: { label: "On the call", tone: "bg-[#e8f7ee] text-[#1d7a46]" },
  ended: { label: "Completed", tone: "bg-subtle text-ink-2" },
  missed: { label: "Not answered", tone: "bg-[#fff1ee] text-[#c4281a]" },
  canceled: { label: "Canceled", tone: "bg-subtle text-ink-3" },
  failed: { label: "Failed", tone: "bg-[#fff1ee] text-[#c4281a]" },
};

export function PhaseBadge({ phase, className }: { phase: string; className?: string }) {
  const c = PHASE_COPY[phase] ?? PHASE_COPY.connecting!;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium", c.tone, className)} data-testid={`badge-call-${phase}`}>
      {OPEN_PHASES.has(phase) && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />}
      {c.label}
    </span>
  );
}

export function PhaseIcon({ phase }: { phase: string }) {
  const Icon = phase === "scheduled" ? CalendarClock : phase === "missed" ? PhoneMissed : phase === "failed" || phase === "canceled" ? PhoneOff : phase === "ended" ? PhoneIncoming : PhoneCall;
  return (
    <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", phase === "ended" ? "bg-ink text-white" : phase === "failed" || phase === "missed" ? "bg-[#fff1ee] text-[#c4281a]" : "bg-brand-soft text-brand-ink")}>
      <Icon className="h-4 w-4" />
    </span>
  );
}

export function durationText(sec?: number | null) {
  if (!sec) return null;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m} min ${s.toString().padStart(2, "0")} s` : `${s} s`;
}

/** Live updates for call screens: realtime hint + a poll while a call is open. */
export function useCallsLive(enabled = true) {
  const qc = useQueryClient();
  useRealtime(
    "patient",
    (e) => {
      if (e.type !== "call_update") return;
      qc.invalidateQueries({ queryKey: getListPhoneCallsQueryKey() });
      if (e.callId) qc.invalidateQueries({ queryKey: getGetPhoneCallQueryKey(e.callId) });
    },
    enabled,
  );
}

export function ScheduleCallSheet({ open, onOpenChange, defaultLanguage }: { open: boolean; onOpenChange: (o: boolean) => void; defaultLanguage: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const initial = useMemo(() => {
    const d = new Date(Date.now() + 60 * 60_000);
    d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
    const pad = (n: number) => n.toString().padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }, []);
  const [when, setWhen] = useState(initial);
  const [purpose, setPurpose] = useState("");
  const [lang, setLang] = useState(defaultLanguage);
  const create = useCreatePhoneCall({
    mutation: {
      onSuccess: (c) => {
        qc.invalidateQueries({ queryKey: getListPhoneCallsQueryKey() });
        toast({ title: "Call scheduled", description: c.scheduledAt ? format(parseISO(c.scheduledAt), "EEE d MMM, h:mm a") : undefined });
        onOpenChange(false);
      },
      onError: (e) => toast({ title: "Could not schedule", description: errMsg(e), variant: "destructive" }),
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const at = new Date(when);
    if (Number.isNaN(at.getTime()) || at.getTime() - Date.now() < 3 * 60_000) {
      toast({ title: "Pick a later time", description: "Choose a time at least 3 minutes from now.", variant: "destructive" });
      return;
    }
    create.mutate({ data: { scheduledAt: at.toISOString(), purpose: purpose.trim() || undefined, language: lang } });
  };
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Schedule a call" description="PulseLine Care will ring your phone at this time.">
      <form onSubmit={submit} className="space-y-3">
        <Field label="When">
          <input type="datetime-local" value={when} min={initial.slice(0, 10) + "T00:00"} onChange={(e) => setWhen(e.target.value)} className={fieldCls} required data-testid="input-call-when" />
        </Field>
        <Field label="What should it be about?" hint="Optional. For example: check if I took my evening medicines.">
          <input value={purpose} onChange={(e) => setPurpose(e.target.value)} maxLength={300} placeholder="Medicine check-in" className={fieldCls} data-testid="input-call-purpose" />
        </Field>
        <Field label="Language">
          <select value={lang} onChange={(e) => setLang(e.target.value)} className={fieldCls} data-testid="select-call-language">
            {CALL_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </Field>
        <PillButton type="submit" size="lg" className="w-full" disabled={create.isPending} testId="button-confirm-schedule">
          {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />} Schedule call
        </PillButton>
      </form>
    </BottomSheet>
  );
}

/** Live card for one open or scheduled call, with cancel. */
export function ActiveCallCard({ call }: { call: PhoneCallDto }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const cancel = useCancelPhoneCall({
    mutation: {
      onSuccess: () => qc.invalidateQueries({ queryKey: getListPhoneCallsQueryKey() }),
      onError: (e) => toast({ title: "Could not cancel", description: errMsg(e), variant: "destructive" }),
    },
  });
  const canCancel = call.phase === "scheduled" || call.phase === "connecting" || call.phase === "ringing";
  const sub =
    call.phase === "scheduled" && call.scheduledAt
      ? `${format(parseISO(call.scheduledAt), "EEE d MMM, h:mm a")} · ${call.languageLabel}`
      : call.phase === "live"
        ? `Talking now in ${call.languageLabel}. Hang up on your phone to end.`
        : `Calling ${call.toPhone}. Keep your phone close.`;
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 shadow-card" data-testid={`card-active-call-${call.id}`}>
      <PhaseIcon phase={call.phase} />
      <Link href={`/app/calls/${call.id}`} className="min-w-0 flex-1">
        <PhaseBadge phase={call.phase} />
        <div className="mt-1 truncate text-[13px] text-ink-3">{sub}</div>
      </Link>
      {canCancel && (
        <button onClick={() => cancel.mutate({ id: call.id })} disabled={cancel.isPending} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-subtle disabled:opacity-50" aria-label="Cancel call" data-testid={`button-cancel-call-${call.id}`}>
          {cancel.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
        </button>
      )}
    </motion.div>
  );
}

/**
 * "Call my phone": the AI care agent rings the patient's real phone now,
 * or at a scheduled time. Shows open/scheduled calls live.
 */
export function PhoneCallPanel({ compact = false }: { compact?: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const setup = useGetCallSetup();
  const calls = useListPhoneCalls({
    query: {
      queryKey: getListPhoneCallsQueryKey(),
      refetchInterval: (q) => ((q.state.data ?? []).some((c) => OPEN_PHASES.has(c.phase)) ? 3000 : 30000),
    },
  });
  useCallsLive(!!setup.data?.enabled);
  const create = useCreatePhoneCall({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getListPhoneCallsQueryKey() });
        toast({ title: "Calling your phone", description: "Pick up when it rings." });
      },
      onError: (e) => {
        qc.invalidateQueries({ queryKey: getListPhoneCallsQueryKey() });
        toast({ title: "Call not placed", description: errMsg(e), variant: "destructive" });
      },
    },
  });

  if (setup.isLoading) return <Shimmer className="h-28" />;
  const s = setup.data;
  const open = (calls.data ?? []).filter((c) => OPEN_PHASES.has(c.phase) || c.phase === "scheduled");
  const busy = open.some((c) => OPEN_PHASES.has(c.phase));

  let note: React.ReactNode = null;
  if (!s || !s.enabled) note = <>Calling not set up. An admin needs to add a Bolna key (BOLNA_API_KEY_1).</>;
  else if (!s.phoneOnProfile) note = <>Add your phone number to your <Link href="/app/profile" className="font-medium underline underline-offset-2">profile</Link> so PulseLine knows where to call.</>;
  else if (!s.phoneValid) note = <>The phone on your <Link href="/app/profile" className="font-medium underline underline-offset-2">profile</Link> does not look valid. Use a 10-digit mobile number.</>;
  const ready = !note;

  return (
    <div className={cn("rounded-3xl border border-line bg-surface p-4 shadow-card", compact && "p-3.5")} data-testid="panel-phone-call">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[radial-gradient(circle_at_35%_30%,#ff8a6a,#f53b2a_60%,#c71f12)] text-white">
          <PhoneCall className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold text-ink" data-testid="text-phone-call-title">Call my phone</div>
          <p className="mt-0.5 text-[13px] text-ink-3" data-testid="text-phone-call-sub">
            {ready ? `PulseLine Care rings ${s!.phone} and talks in ${s!.languageLabel}. It knows your medicines and records.` : note}
          </p>
        </div>
      </div>
      {ready && (
        <div className="mt-3 flex gap-2">
          <PillButton className="flex-1" onClick={() => create.mutate({ data: { language: s!.language } })} disabled={create.isPending || busy} testId="button-call-my-phone">
            {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneCall className="h-4 w-4" />} {busy ? "Call in progress" : "Call now"}
          </PillButton>
          <PillButton variant="outline" onClick={() => setScheduleOpen(true)} testId="button-schedule-call"><CalendarClock className="h-4 w-4" /> Schedule</PillButton>
        </div>
      )}
      {open.length > 0 && <div className="mt-3 space-y-2">{open.map((c) => <ActiveCallCard key={c.id} call={c} />)}</div>}
      <Link href="/app/calls" className="-mb-1 mt-2 flex h-10 items-center justify-between rounded-xl px-1 text-[13px] font-medium text-ink-2 hover:text-ink" data-testid="link-call-history">
        Call history{calls.data?.length ? ` · ${calls.data.length}` : ""} <ChevronRight className="h-4 w-4" />
      </Link>
      {scheduleOpen && s && <ScheduleCallSheet open={scheduleOpen} onOpenChange={setScheduleOpen} defaultLanguage={s.language} />}
    </div>
  );
}

export function CallRow({ call }: { call: PhoneCallDto }) {
  const when = call.scheduledAt && call.phase === "scheduled" ? call.scheduledAt : call.startedAt ?? call.createdAt;
  return (
    <Link href={`/app/calls/${call.id}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3 hover:bg-subtle" data-testid={`row-call-${call.id}`}>
      <PhaseIcon phase={call.phase} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium text-ink">{call.summary ? call.summary.split(/(?<=[.!?])\s/)[0] : call.purpose || (call.scheduledAt ? "Scheduled check-in" : "Call you asked for")}</div>
        <div className="mt-0.5 text-[12.5px] text-ink-3">
          {format(parseISO(when), "d MMM, h:mm a")}
          {call.durationSec ? ` · ${durationText(call.durationSec)}` : ""} · {call.languageLabel}
        </div>
      </div>
      <PhaseBadge phase={call.phase} className="hidden sm:inline-flex" />
      <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" />
    </Link>
  );
}

export function relative(isoStr: string) {
  return formatDistanceToNowStrict(parseISO(isoStr), { addSuffix: true });
}

