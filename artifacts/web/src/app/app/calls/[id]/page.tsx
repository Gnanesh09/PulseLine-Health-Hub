"use client";

import { useParams } from "next/navigation";
import { format, parseISO } from "date-fns";
import { motion } from "framer-motion";
import { getGetPhoneCallQueryKey, useGetPhoneCall } from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { EmptyState, ErrorState, ListGroup, PageHeader, SectionHeader, Shimmer } from "@/components/patient/kit";
import { ActiveCallCard, PhaseBadge, durationText, useCallsLive } from "@/components/patient/phone-calls";
import { FileText } from "lucide-react";

const API_BASE = "/api";

function Row({ label, value, testId }: { label: string; value: React.ReactNode; testId?: string }) {
  return (
    <div className="flex min-h-[48px] items-center gap-3 px-4 py-2.5">
      <span className="w-28 shrink-0 text-[14px] text-ink-3">{label}</span>
      <span className="min-w-0 flex-1 text-right text-[15px] text-ink" data-testid={testId}>{value ?? "—"}</span>
    </div>
  );
}

export default function CallDetailPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const call = useGetPhoneCall(id, {
    query: {
      queryKey: getGetPhoneCallQueryKey(id),
      enabled: Number.isFinite(id),
      refetchInterval: (q) => (q.state.data && ["connecting", "ringing", "live", "scheduled"].includes(q.state.data.phase) ? 3000 : false),
    },
  });
  useCallsLive();

  if (call.isLoading) return <div className="space-y-4"><Shimmer className="h-7 w-40 rounded-lg" /><Shimmer className="h-24" /><Shimmer className="h-48" /></div>;
  if (call.isError || !call.data) return <ErrorState onRetry={() => call.refetch()} message="This call could not be loaded." />;
  const c = call.data;
  const open = ["connecting", "ringing", "live", "scheduled"].includes(c.phase);
  const when = c.startedAt ?? c.scheduledAt ?? c.createdAt;
  const followUps = (c.extracted && Array.isArray((c.extracted as Record<string, unknown>).follow_ups) ? ((c.extracted as Record<string, unknown>).follow_ups as unknown[]).map(String) : []);

  return (
    <div className="space-y-5">
      <PageHeader title="Call with PulseLine Care" back={{ href: "/app/calls", label: "Calls" }} meta={format(parseISO(when), "EEEE d MMM yyyy, h:mm a")} />

      {open ? <ActiveCallCard call={c} /> : <PhaseBadge phase={c.phase} />}

      {c.error && c.phase === "failed" && (
        <div className="rounded-2xl border border-[#ffd6cf] bg-[#fff6f4] px-4 py-3 text-[14px] text-[#8a2a1f]" data-testid="text-call-error">{c.error}</div>
      )}

      {c.summary && (
        <section>
          <SectionHeader title="Summary" />
          <div className="rounded-2xl border border-line bg-surface p-4 text-[15px] leading-relaxed text-ink shadow-card" data-testid="text-call-summary">
            {c.summary}
            {followUps.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-[14px] text-ink-2">{followUps.map((f, i) => <li key={i}>{f}</li>)}</ul>
            )}
          </div>
        </section>
      )}

      {c.hasRecording && (
        <section>
          <SectionHeader title="Recording" />
          <div className="rounded-2xl border border-line bg-surface p-3 shadow-card">
            <audio controls preload="none" src={`${API_BASE}/calls/${c.id}/recording`} className="w-full" data-testid="audio-call-recording" />
          </div>
        </section>
      )}

      <section>
        <SectionHeader title="Transcript" />
        {c.transcript.length === 0 ? (
          <EmptyState icon={FileText} title={open ? "Transcript comes after the call" : "No transcript"} body={open ? "It appears here a few seconds after you hang up." : "Nothing was said on this call."} />
        ) : (
          <div className="space-y-2" data-testid="list-transcript">
            {c.transcript.map((l, i) => (
              <motion.div key={i} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 12) * 0.02 } }} className={cn("flex", l.role === "patient" ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 text-[14.5px] leading-snug", l.role === "patient" ? "rounded-br-md bg-[#f53b2a] text-white" : "rounded-bl-md border border-line bg-surface text-ink")}>
                  <div className={cn("mb-0.5 text-[11px] font-semibold uppercase tracking-wide", l.role === "patient" ? "text-white/75" : "text-ink-3")}>{l.role === "patient" ? "You" : "PulseLine Care"}</div>
                  {l.text}
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionHeader title="Details" />
        <ListGroup>
          <Row label="Status" value={c.status} testId="text-call-status" />
          <Row label="Duration" value={durationText(c.durationSec)} testId="text-call-duration" />
          <Row label="Language" value={c.languageLabel} />
          <Row label="Phone" value={c.toPhone} />
          {c.purpose && <Row label="Reason" value={c.purpose} />}
          {c.terminationReason && <Row label="Ended" value={c.terminationReason} />}
          {c.account && <Row label="Line" value={`Account ${c.account}`} testId="text-call-account" />}
        </ListGroup>
      </section>
    </div>
  );
}
