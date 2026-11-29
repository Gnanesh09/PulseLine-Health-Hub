"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { format, parseISO } from "date-fns";
import {
  Activity, Baby, FileText, FlaskConical, HeartPulse, Hospital, Pill, Sparkles, Stethoscope, Users, Flag,
} from "lucide-react";
import { getGetTimelineQueryKey, useGetTimeline, type TimelineEvent } from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { EmptyState, ErrorState, Shimmer } from "@/components/patient/kit";

const KIND: Record<string, { Icon: typeof Pill; label: string }> = {
  signup: { Icon: Baby, label: "Joined" },
  record: { Icon: FileText, label: "Record" },
  visit: { Icon: Hospital, label: "Visit" },
  medication: { Icon: Pill, label: "Medicine" },
  diagnosis: { Icon: Stethoscope, label: "Diagnosis" },
  lab: { Icon: FlaskConical, label: "Lab" },
  care_request: { Icon: HeartPulse, label: "Care request" },
  ai_insight: { Icon: Sparkles, label: "Insight" },
  family: { Icon: Users, label: "Family" },
  milestone: { Icon: Flag, label: "Milestone" },
};

const SEV = {
  critical: { stroke: "#f53b2a", amp: 18, dot: "bg-[#f53b2a]", card: "border-[#ffc9bf] bg-[#fff4f1]" },
  attention: { stroke: "#f0a500", amp: 12, dot: "bg-[#ffc83d]", card: "border-[#f9e2a6] bg-[#fffaea]" },
  info: { stroke: "#f53b2a", amp: 7, dot: "bg-white border-2 border-[#f53b2a]", card: "border-[#f1e4dc] bg-white" },
};

function Beat({ sev, i }: { sev: keyof typeof SEV; i: number }) {
  const { stroke, amp } = SEV[sev];
  const c = 28;
  const d = `M${c} 0 V14 L${c - amp * 0.5} 19 L${c + amp} 26 L${c - amp} 33 L${c + amp * 0.4} 38 L${c} 42 V56`;
  return (
    <svg viewBox="0 0 56 56" className="absolute left-0 top-0 h-14 w-14 overflow-visible" fill="none" aria-hidden>
      <motion.path d={d} stroke={stroke} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: 0.7, delay: i * 0.04, ease: "easeInOut" }} />
    </svg>
  );
}

function EventRow({ e, i }: { e: TimelineEvent; i: number }) {
  const sev = (e.severity === "critical" || e.severity === "attention" ? e.severity : "info") as keyof typeof SEV;
  const k = KIND[e.kind] ?? { Icon: Activity, label: e.kind };
  const href = e.refType === "record" && e.refId ? `/app/records/${e.refId}` : e.refType === "care_request" || e.refType === "encounter" ? "/app/care" : null;
  const body = (
    <motion.div initial={{ opacity: 0, x: 14 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: 0.45, delay: 0.1 }} className={cn("rounded-[22px] border p-3.5", SEV[sev].card)}>
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <k.Icon className="h-3.5 w-3.5 text-[#c4281a]" /> {k.label} · {format(parseISO(e.occurredAt), "d MMM, h:mm a")}
      </div>
      <div className="mt-1 font-semibold text-[14.5px] leading-snug">{e.title}</div>
      {e.description && <p className="mt-0.5 text-[13px] text-[#5c5158] line-clamp-3">{e.description}</p>}
      {e.organizationName && <div className="mt-1.5 inline-flex rounded-full bg-black/5 px-2 py-0.5 text-[11px]">{e.organizationName}</div>}
    </motion.div>
  );
  return (
    <li className="relative pl-16 pb-4" data-testid={`event-${e.id}`}>
      <div className="absolute left-[27px] top-0 bottom-0 w-[2.4px] bg-[#f53b2a]/25" />
      <Beat sev={sev} i={i} />
      <span className={cn("absolute left-[22px] top-[21px] h-3 w-3 rounded-full", SEV[sev].dot, sev === "critical" && "ring-4 ring-[#f53b2a]/20")} />
      {href ? <Link href={href} data-testid={`link-event-${e.id}`}>{body}</Link> : body}
    </li>
  );
}

export default function TimelinePage() {
  const [year, setYear] = useState<number | undefined>(undefined);
  const params = year ? { year } : undefined;
  const tl = useGetTimeline(params, { query: { queryKey: getGetTimelineQueryKey(params) } });
  const years = tl.data?.years ?? [];
  const activeYear = year ?? years[0];

  return (
    <div className="pt-1">
      <div className="relative overflow-hidden rounded-[30px] bg-[#231f24] px-5 pt-5 pb-4 text-[#fbf5ef]">
        <div className="text-[10px] uppercase tracking-[0.22em] text-[#ffc83d]">The Pulse Line</div>
        <h1 className="font-domine text-[26px] font-bold leading-tight mt-1">Everything that happened to you, <span className="text-[#ff8a6a]">in one line.</span></h1>
        <svg viewBox="0 0 400 60" className="mt-3 w-full h-14" fill="none" preserveAspectRatio="none">
          <motion.path d="M0 30 H90 L100 12 L112 50 L124 4 L136 44 L146 30 H230 L238 20 L246 38 L254 30 H400" stroke="#f53b2a" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.8, ease: "easeInOut" }} />
          <motion.circle r="4" fill="#ffc83d" initial={{ cx: 0, cy: 30 }} animate={{ cx: [0, 400] }} transition={{ duration: 4, repeat: Infinity, ease: "linear" }} cy={30} />
        </svg>
        <div className="mt-1 text-[12.5px] text-[#cfc4bd]" data-testid="text-timeline-total">{tl.data ? `${tl.data.total} moments recorded` : " "}</div>
      </div>

      {years.length > 0 && (
        <div className="sticky top-[68px] z-20 -mx-4 mt-4 flex gap-2 overflow-x-auto bg-[#fdf8f4]/90 px-4 py-2 backdrop-blur [scrollbar-width:none]">
          {years.map((y) => (
            <button key={y} onClick={() => setYear(y)} className={cn("relative rounded-full px-4 py-1.5 font-museo font-bold text-[15px]", activeYear === y ? "text-white" : "text-[#8b7f85] bg-white border border-[#f1e4dc]")} data-testid={`button-year-${y}`}>
              {activeYear === y && <motion.span layoutId="year-pill" className="absolute inset-0 rounded-full bg-[#f53b2a]" />}
              <span className="relative">{y}</span>
            </button>
          ))}
        </div>
      )}

      <div className="mt-4">
        {tl.isLoading ? (
          <div className="space-y-3 pl-16">{[0, 1, 2, 3].map((i) => <Shimmer key={i} className="h-20" />)}</div>
        ) : tl.isError ? (
          <ErrorState onRetry={() => tl.refetch()} />
        ) : !tl.data?.months.length ? (
          <EmptyState icon={Activity} title="Your line starts here" body="Upload a report or visit a PulseLine hospital — each moment becomes a beat on your line." action={<Link href="/app/records" className="rounded-full bg-[#f53b2a] px-4 py-2 text-sm text-white" data-testid="link-timeline-upload">Add first record</Link>} />
        ) : (
          tl.data.months.map((m) => (
            <section key={m.month} data-testid={`month-${m.month}`}>
              <div className="relative flex items-center gap-3 py-3">
                <div className="relative z-10 grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#ffc83d] font-museo text-[12px] font-bold leading-none text-[#3a2a00] text-center">
                  {format(parseISO(m.month + "-01"), "MMM")}
                  <br />
                  <span className="text-[10px] font-medium">{format(parseISO(m.month + "-01"), "yyyy")}</span>
                </div>
                <div>
                  <div className="font-domine text-[18px] font-bold">{m.label}</div>
                  <div className="text-[12px] text-muted-foreground">{m.events.length} {m.events.length === 1 ? "moment" : "moments"}</div>
                </div>
              </div>
              <ol>{m.events.map((e, i) => <EventRow key={e.id} e={e} i={i} />)}</ol>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
