"use client";

import { useState } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import {
  Activity, Baby, FileText, FlaskConical, HeartPulse, Hospital, Pill, Sparkles, Stethoscope, Users, Flag, ChevronRight,
} from "lucide-react";
import { getGetTimelineQueryKey, useGetTimeline, type TimelineEvent } from "@workspace/api-client-react";
import {
  BottomSheet, Chip, ChipRow, EmptyState, ErrorState, ListGroup, ListRow, PageHeader, RowsSkeleton, SectionHeader, StatusBadge, type IconTone,
} from "@/components/patient/kit";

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

const SEV_TONE: Record<string, IconTone> = { critical: "brand", attention: "sun" };

function eventHref(e: TimelineEvent) {
  if (e.refType === "record" && e.refId) return `/app/records/${e.refId}`;
  if (e.refType === "care_request" || e.refType === "encounter") return "/app/care";
  return null;
}

export default function TimelinePage() {
  const [year, setYear] = useState<number | undefined>(undefined);
  const [open, setOpen] = useState<TimelineEvent | null>(null);
  const params = year ? { year } : undefined;
  const tl = useGetTimeline(params, { query: { queryKey: getGetTimelineQueryKey(params) } });
  const years = tl.data?.years ?? [];
  const activeYear = year ?? years[0];
  const openKind = open ? KIND[open.kind] ?? { Icon: Activity, label: open.kind } : null;
  const openHref = open ? eventHref(open) : null;

  return (
    <div>
      <PageHeader title="Pulse Line" meta={<span data-testid="text-timeline-total">{tl.data ? `${tl.data.total} events` : "\u00a0"}</span>} />

      {years.length > 1 && (
        <ChipRow className="mb-3">
          {years.map((y) => (
            <Chip key={y} active={activeYear === y} onClick={() => setYear(y)} testId={`button-year-${y}`}>{y}</Chip>
          ))}
        </ChipRow>
      )}

      {tl.isLoading ? (
        <RowsSkeleton rows={6} />
      ) : tl.isError ? (
        <ErrorState onRetry={() => tl.refetch()} />
      ) : !tl.data?.months.length ? (
        <EmptyState icon={Activity} title="No events yet" action={<Link href="/app/records" className="inline-flex h-11 items-center rounded-full bg-[#f53b2a] px-5 text-[15px] font-medium text-white" data-testid="link-timeline-upload">Add a record</Link>} />
      ) : (
        <div className="space-y-5">
          {tl.data.months.map((m) => (
            <section key={m.month} data-testid={`month-${m.month}`}>
              <SectionHeader title={m.label} action={<span className="text-[13px] text-ink-3">{m.events.length}</span>} />
              <ListGroup>
                {m.events.map((e) => {
                  const k = KIND[e.kind] ?? { Icon: Activity, label: e.kind };
                  return (
                    <ListRow
                      key={e.id}
                      onClick={() => setOpen(e)}
                      icon={k.Icon}
                      tone={SEV_TONE[e.severity ?? ""] ?? "ink"}
                      title={e.title}
                      subtitle={`${k.label} · ${format(parseISO(e.occurredAt), "d MMM, h:mm a")}`}
                      testId={`event-${e.id}`}
                    />
                  );
                })}
              </ListGroup>
            </section>
          ))}
        </div>
      )}

      <BottomSheet open={!!open} onOpenChange={(o) => !o && setOpen(null)} title={open?.title ?? ""} description={open && openKind ? `${openKind.label} · ${format(parseISO(open.occurredAt), "d MMM yyyy, h:mm a")}` : undefined}>
        {open && (
          <div className="space-y-4">
            {(open.severity === "critical" || open.severity === "attention") && (
              <StatusBadge tone={open.severity === "critical" ? "brand" : "sun"}>{open.severity === "critical" ? "Critical" : "Needs attention"}</StatusBadge>
            )}
            {open.description && <p className="text-[15px] leading-relaxed text-ink">{open.description}</p>}
            {open.organizationName && (
              <div className="flex items-center gap-2 text-[14px] text-ink-2"><Hospital className="h-4 w-4 text-ink-3" /> {open.organizationName}</div>
            )}
            {openHref && (
              <Link href={openHref} className="flex h-12 items-center justify-center gap-1 rounded-full bg-[#f53b2a] text-[15px] font-medium text-white" data-testid={`link-event-${open.id}`}>
                Open <ChevronRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
