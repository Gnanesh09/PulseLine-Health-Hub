"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import {
  ArrowRight, Check, Plus, Pill, CalendarClock, FlaskConical, ListTodo, Footprints, UserPlus, Trash2, FileText,
  Sparkles, Stethoscope, FolderHeart, QrCode, Activity, Users, ChevronRight,
} from "lucide-react";
import {
  getGetPatientHomeQueryKey,
  getListFamilyQueryKey,
  getListScheduleQueryKey,
  useAddFamilyMember,
  useCreateScheduleItem,
  useDeleteScheduleItem,
  useListMyCareRequests,
  useListRecords,
  useRemoveFamilyMember,
  useUpdateScheduleItem,
  type PatientHome,
  type ScheduleItem,
  type ScheduleKind,
  type UiSection,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { UrgencyBadge } from "@/components/ai/parts";
import {
  BottomSheet, Card, Chip, EmptyState, Field, IconButton, ListGroup, ListRow, PillButton, SectionHeader, SeeAll, StatusBadge,
  errMsg, fieldCls, initials,
} from "./kit";

export type SectionProps = { home: PatientHome; section: UiSection };

/* ------------------------------------------------------------------ */
/* Primary blocks (always above the fold on a phone)                   */
/* ------------------------------------------------------------------ */

const KIND_ICON: Record<string, typeof Pill> = { medication: Pill, appointment: CalendarClock, test: FlaskConical, task: ListTodo, activity: Footprints };

function useScheduleToggle(item: ScheduleItem) {
  const qc = useQueryClient();
  const [status, setStatus] = useState(item.status);
  const update = useUpdateScheduleItem({
    mutation: {
      onSuccess: () => qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() }),
      onError: () => setStatus(item.status),
    },
  });
  const toggle = () => {
    const next = status === "done" ? "pending" : "done";
    setStatus(next);
    update.mutate({ id: item.id, data: { status: next } });
  };
  return { done: status === "done", toggle };
}

function CheckButton({ done, onClick, testId }: { done: boolean; onClick: () => void; testId: string }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.85 }}
      onClick={onClick}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full"
      data-testid={testId}
      aria-label={done ? "Mark not done" : "Mark done"}
      aria-pressed={done}
    >
      <span className={cn("grid h-7 w-7 place-items-center rounded-full border-2 transition-colors", done ? "border-ok bg-ok" : "border-line-strong bg-surface")}>
        <AnimatePresence>
          {done && (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: "spring", stiffness: 500, damping: 20 }}>
              <Check className="h-4 w-4 text-white" strokeWidth={3} />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </motion.button>
  );
}

function ScheduleRow({ item }: { item: ScheduleItem }) {
  const qc = useQueryClient();
  const { done, toggle } = useScheduleToggle(item);
  const del = useDeleteScheduleItem({ mutation: { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() }); qc.invalidateQueries({ queryKey: getListScheduleQueryKey() }); } } });
  const Icon = KIND_ICON[item.kind] || ListTodo;
  return (
    <li className="flex items-center gap-1 py-1 pl-1 pr-1" data-testid={`row-schedule-${item.id}`}>
      <CheckButton done={done} onClick={toggle} testId={`button-check-${item.id}`} />
      <div className="min-w-0 flex-1">
        <div className={cn("truncate text-[15px] font-medium text-ink", done && "text-ink-3 line-through")}>{item.title}</div>
        <div className="flex items-center gap-1.5 truncate text-[13px] text-ink-3">
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span>{format(parseISO(item.dueAt), "h:mm a")}</span>
          {item.detail && <span className="truncate">· {item.detail}</span>}
        </div>
      </div>
      <IconButton icon={Trash2} label={`Delete ${item.title}`} onClick={() => del.mutate({ id: item.id })} testId={`button-delete-schedule-${item.id}`} className="text-ink-3" />
    </li>
  );
}

function AddScheduleSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [kind, setKind] = useState<ScheduleKind>("medication");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [time, setTime] = useState(format(new Date(Date.now() + 3600_000), "HH:mm"));
  const create = useCreateScheduleItem({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
        qc.invalidateQueries({ queryKey: getListScheduleQueryKey() });
        toast({ title: "Added to today" });
        setTitle(""); setDetail("");
        onOpenChange(false);
      },
      onError: (e) => toast({ title: "Could not add", description: errMsg(e), variant: "destructive" }),
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const [h, m] = time.split(":").map(Number);
    const d = new Date(); d.setHours(h, m, 0, 0);
    create.mutate({ data: { kind, title, detail: detail || undefined, dueAt: d.toISOString() } });
  };
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Add to today">
      <form onSubmit={submit} className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {(["medication", "appointment", "test", "task", "activity"] as ScheduleKind[]).map((k) => (
            <Chip key={k} active={kind === k} onClick={() => setKind(k)} testId={`chip-kind-${k}`}><span className="capitalize">{k}</span></Chip>
          ))}
        </div>
        <Field label="Title"><input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Metformin 500 mg" className={fieldCls} data-testid="input-schedule-title" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Time"><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={fieldCls} data-testid="input-schedule-time" /></Field>
          <Field label="Note"><input value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Optional" className={fieldCls} data-testid="input-schedule-detail" /></Field>
        </div>
        <PillButton type="submit" size="lg" className="w-full" disabled={create.isPending} testId="button-save-schedule">{create.isPending ? "Adding..." : "Add"}</PillButton>
      </form>
    </BottomSheet>
  );
}

/** Today's next medicine or task, with the full day in a sheet. */
export function NextUp({ home, section }: SectionProps) {
  const [dayOpen, setDayOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const items = [...home.today].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const done = items.filter((i) => i.status === "done").length;
  const next = items.find((i) => i.status !== "done");
  const pct = items.length ? (done / items.length) * 100 : 0;

  return (
    <section data-testid="section-schedule">
      <Card className="p-1">
        <div className="flex items-center justify-between px-3 pt-2">
          <div className="flex items-center gap-2">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-ink-3">{section.title || "Today"}</h2>
            {items.length > 0 && <span className="text-[13px] tabular-nums text-ink-3" data-testid="text-schedule-progress">{done}/{items.length}</span>}
          </div>
          <IconButton icon={Plus} label="Add to today" variant="soft" onClick={() => setAddOpen(true)} testId="button-add-schedule" className="h-9 w-9 tap" />
        </div>
        {items.length > 0 && (
          <div className="mx-3 mt-1 h-1 overflow-hidden rounded-full bg-subtle">
            <motion.div className="h-full rounded-full bg-[#f53b2a]" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
          </div>
        )}
        {next ? (
          <NextItem key={next.id} item={next} />
        ) : (
          <div className="flex min-h-[60px] items-center gap-3 px-3 py-2">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-ok-soft text-ok"><Check className="h-5 w-5" /></span>
            <div className="text-[15px] font-medium text-ink">{items.length ? "All done for today" : "Nothing scheduled"}</div>
          </div>
        )}
        {items.length > 0 && (
          <button type="button" onClick={() => setDayOpen(true)} className="flex h-11 w-full items-center justify-center gap-1 rounded-xl text-[14px] font-medium text-brand-ink hover:bg-subtle" data-testid="button-open-day">
            View day <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </Card>
      <BottomSheet open={dayOpen} onOpenChange={setDayOpen} title={format(new Date(), "EEEE, d MMM")} description={`${done} of ${items.length} done`}>
        <ul className="divide-y divide-line">{items.map((i) => <ScheduleRow key={i.id} item={i} />)}</ul>
        <PillButton variant="soft" className="mt-3 w-full" onClick={() => { setDayOpen(false); setAddOpen(true); }} testId="button-day-add"><Plus className="h-4 w-4" /> Add</PillButton>
      </BottomSheet>
      <AddScheduleSheet open={addOpen} onOpenChange={setAddOpen} />
    </section>
  );
}

function NextItem({ item }: { item: ScheduleItem }) {
  const { done, toggle } = useScheduleToggle(item);
  const Icon = KIND_ICON[item.kind] || ListTodo;
  return (
    <div className="flex items-center gap-2 px-1 py-1" data-testid={`row-schedule-${item.id}`}>
      <CheckButton done={done} onClick={toggle} testId={`button-check-${item.id}`} />
      <div className="min-w-0 flex-1">
        <div className={cn("truncate text-[16px] font-semibold text-ink", done && "text-ink-3 line-through")} data-testid="text-next-title">{item.title}</div>
        <div className="flex items-center gap-1.5 truncate text-[13px] text-ink-3">
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span className="font-medium text-brand-ink">{format(parseISO(item.dueAt), "h:mm a")}</span>
          {item.detail && <span className="truncate">· {item.detail}</span>}
        </div>
      </div>
    </div>
  );
}

/** One AI entry point on home. */
export function AskPrompt() {
  return (
    <Link href="/app/ai" className="flex h-14 items-center gap-3 rounded-2xl border border-line bg-surface pl-4 pr-2 shadow-card transition-colors hover:border-line-strong" data-testid="link-ask-ai">
      <Sparkles className="h-5 w-5 shrink-0 text-[#f53b2a]" />
      <span className="flex-1 truncate text-[15px] text-ink-3">Ask about a report or symptom</span>
      <span className="grid h-10 w-10 place-items-center rounded-full bg-[#f53b2a] text-white"><ArrowRight className="h-[18px] w-[18px]" /></span>
    </Link>
  );
}

const QA = [
  { href: "/app/records", label: "Add report", Icon: FolderHeart, cls: "bg-warn-soft text-warn" },
  { href: "/app/care", label: "Hospital", Icon: Stethoscope, cls: "bg-info-soft text-info" },
  { href: "/app/profile", label: "Pulse Card", Icon: QrCode, cls: "bg-brand-soft text-[#e0321f]" },
  { href: "/app/timeline", label: "Pulse Line", Icon: Activity, cls: "bg-ok-soft text-ok" },
];

export function QuickActions({ section }: SectionProps) {
  return (
    <section data-testid="section-quick-actions" aria-label={section.title || "Quick actions"}>
      <div className="grid grid-cols-4 gap-2">
        {QA.map(({ href, label, Icon, cls }, i) => (
          <Link key={href} href={href} className="flex flex-col items-center gap-1.5 rounded-2xl py-1.5" data-testid={`link-quick-${i}`}>
            <span className={cn("grid h-12 w-12 place-items-center rounded-2xl", cls)}><Icon className="h-[22px] w-[22px]" /></span>
            <span className="w-full truncate text-center text-[12px] font-medium text-ink-2">{label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

const SEV_DOT: Record<string, string> = { critical: "bg-[#f53b2a]", attention: "bg-[#ffc83d]" };

export function PulsePreview({ home, section }: SectionProps) {
  const events = (home.recentEvents ?? []).slice(0, 2);
  return (
    <section data-testid="section-pulse-line">
      <SectionHeader title={section.title || "Pulse Line"} action={<SeeAll href="/app/timeline" testId="link-pulse-line" />} />
      {events.length ? (
        <ListGroup>
          {events.map((e) => (
            <ListRow
              key={e.id}
              href="/app/timeline"
              chevron={false}
              leading={<span className={cn("ml-1 h-2.5 w-2.5 shrink-0 rounded-full", SEV_DOT[e.severity ?? ""] ?? "bg-line-strong")} />}
              title={e.title}
              trailing={<span className="shrink-0 text-[13px] tabular-nums text-ink-3">{format(parseISO(e.occurredAt), "d MMM")}</span>}
              className="min-h-12"
              testId={`row-pulse-${e.id}`}
            />
          ))}
        </ListGroup>
      ) : (
        <Card className="px-4 py-3 text-[14px] text-ink-3">No events yet</Card>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Secondary blocks (below the fold, compact rows)                     */
/* ------------------------------------------------------------------ */

const BANNER_TONE: Record<string, string> = {
  rose: "bg-brand-soft text-[#e0321f]",
  amber: "bg-warn-soft text-warn",
  sky: "bg-info-soft text-info",
  mint: "bg-ok-soft text-ok",
};

function SponsorBanners({ home, section }: SectionProps) {
  if (!home.banners.length) return null;
  return (
    <section data-testid="section-sponsor-banner">
      <SectionHeader title={section.title || "Offers"} />
      <ListGroup>
        {home.banners.slice(0, 3).map((b) => {
          const inner = (
            <>
              <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", BANNER_TONE[b.tone] ?? BANNER_TONE.amber)}><Sparkles className="h-[18px] w-[18px]" /></span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-medium text-ink">{b.title}</div>
                <div className="truncate text-[13px] text-ink-3">{b.sponsor ?? b.subtitle}</div>
              </div>
              <span className="shrink-0 text-[13px] font-medium text-brand-ink">{b.cta}</span>
            </>
          );
          const cls = "flex min-h-[60px] items-center gap-3 px-4 py-2.5 hover:bg-subtle/60";
          return b.href ? (
            <a key={b.id} href={b.href} className={cls} data-testid={`banner-${b.id}`}>{inner}</a>
          ) : (
            <div key={b.id} className={cls} data-testid={`banner-${b.id}`}>{inner}</div>
          );
        })}
      </ListGroup>
    </section>
  );
}

function Family({ home, section }: SectionProps) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [listOpen, setListOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [relation, setRelation] = useState("Parent");
  const [permission, setPermission] = useState("view");
  const refresh = () => { qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() }); qc.invalidateQueries({ queryKey: getListFamilyQueryKey() }); };
  const add = useAddFamilyMember({
    mutation: {
      onSuccess: (m) => { refresh(); toast({ title: `${m.name} added` }); setIdentifier(""); setOpen(false); },
      onError: (e) => toast({ title: "Could not add", description: errMsg(e, "No PulseLine account found."), variant: "destructive" }),
    },
  });
  const remove = useRemoveFamilyMember({ mutation: { onSuccess: () => { refresh(); toast({ title: "Removed" }); } } });
  const fam = home.family;

  return (
    <section data-testid="section-family">
      <SectionHeader title={section.title || "Family"} />
      <ListGroup>
        <ListRow
          onClick={() => (fam.length ? setListOpen(true) : setOpen(true))}
          testId="button-open-family"
          leading={
            fam.length ? (
              <div className="flex -space-x-2">
                {fam.slice(0, 3).map((f, i) => (
                  <span key={f.id} className={cn("grid h-10 w-10 place-items-center rounded-full text-[13px] font-semibold ring-2 ring-surface", i % 2 ? "bg-warn-soft text-warn" : "bg-brand-soft text-brand-ink")}>{initials(f.name)}</span>
                ))}
              </div>
            ) : (
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-subtle text-ink-2"><Users className="h-[18px] w-[18px]" /></span>
            )
          }
          title={fam.length ? fam.map((f) => f.name.split(" ")[0]).join(", ") : "Add family"}
          subtitle={fam.length ? `${fam.length} ${fam.length === 1 ? "member" : "members"}` : undefined}
        />
      </ListGroup>

      <BottomSheet open={listOpen} onOpenChange={setListOpen} title="Family">
        <ul className="divide-y divide-line">
          {fam.map((f) => (
            <li key={f.id} className="flex items-center gap-3 py-2" data-testid={`card-family-${f.id}`}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-ink">{initials(f.name)}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-medium text-ink">{f.name}</div>
                <div className="truncate text-[13px] text-ink-3">{f.relation}{f.age ? ` · ${f.age}` : ""}{f.isCaregiver ? " · Caregiver" : ""}</div>
              </div>
              <IconButton icon={Trash2} label={`Remove ${f.name}`} onClick={() => remove.mutate({ id: f.id })} testId={`button-remove-family-${f.id}`} className="text-ink-3" />
            </li>
          ))}
        </ul>
        <PillButton variant="soft" className="mt-3 w-full" onClick={() => { setListOpen(false); setOpen(true); }} testId="button-add-family"><UserPlus className="h-4 w-4" /> Add family</PillButton>
      </BottomSheet>

      <BottomSheet open={open} onOpenChange={setOpen} title="Add family">
        <form onSubmit={(e) => { e.preventDefault(); add.mutate({ data: { identifier, relation, permission } }); }} className="space-y-4">
          <Field label="Email or PulseLine ID"><input required value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="name@example.com" className={fieldCls} data-testid="input-family-identifier" /></Field>
          <Field label="Relation">
            <div className="flex flex-wrap gap-2">{["Parent", "Spouse", "Child", "Sibling", "Grandparent", "Other"].map((r) => <Chip key={r} active={relation === r} onClick={() => setRelation(r)} testId={`chip-relation-${r}`}>{r}</Chip>)}</div>
          </Field>
          <Field label="Access">
            <div className="flex gap-2"><Chip active={permission === "view"} onClick={() => setPermission("view")} testId="chip-permission-view">Can view</Chip><Chip active={permission === "manage"} onClick={() => setPermission("manage")} testId="chip-permission-manage">Can manage</Chip></div>
          </Field>
          <PillButton type="submit" size="lg" className="w-full" disabled={add.isPending} testId="button-submit-family">{add.isPending ? "Adding..." : "Add"}</PillButton>
        </form>
      </BottomSheet>
    </section>
  );
}

function RecordsGlance({ section }: SectionProps) {
  const { data } = useListRecords();
  const recs = (data ?? []).slice(0, 3);
  return (
    <section data-testid="section-records-glance">
      <SectionHeader title={section.title || "Recent records"} action={<SeeAll href="/app/records" testId="link-all-records" />} />
      {recs.length ? (
        <ListGroup>
          {recs.map((r) => (
            <ListRow
              key={r.id}
              href={`/app/records/${r.id}`}
              icon={FileText}
              title={r.title}
              subtitle={`${r.recordType.replace(/_/g, " ")} · ${format(parseISO(r.recordDate || r.createdAt), "d MMM yyyy")}`}
              trailing={r.status !== "ready" ? <StatusBadge tone="sun">{r.status}</StatusBadge> : undefined}
              testId={`link-record-${r.id}`}
            />
          ))}
        </ListGroup>
      ) : (
        <EmptyState icon={FolderHeart} title="No records yet" action={<Link href="/app/records" className="inline-flex h-11 items-center rounded-full bg-[#f53b2a] px-5 text-[15px] font-medium text-white" data-testid="link-upload-first">Upload</Link>} />
      )}
    </section>
  );
}

function CareRequests({ section }: SectionProps) {
  const { data } = useListMyCareRequests();
  const reqs = (data ?? []).slice(0, 2);
  if (!reqs.length) return null;
  return (
    <section data-testid="section-care-requests">
      <SectionHeader title={section.title || "Hospital requests"} action={<SeeAll href="/app/care" testId="link-all-care" />} />
      <ListGroup>
        {reqs.map((r) => (
          <ListRow
            key={r.id}
            href="/app/care"
            icon={Stethoscope}
            tone="info"
            title={r.message}
            subtitle={r.status}
            trailing={r.triage ? <UrgencyBadge urgency={r.triage.urgency} /> : undefined}
            testId={`link-care-${r.id}`}
          />
        ))}
      </ListGroup>
    </section>
  );
}

function Stats({ home, section }: SectionProps) {
  const s = home.stats;
  const cells: { label: string; v: ReactNode; Icon: typeof Pill; testId: string }[] = [
    { label: "Adherence", v: `${Math.round(s.adherencePercent)}%`, Icon: Activity, testId: "text-adherence" },
    { label: "Records", v: s.records, Icon: FileText, testId: "stat-records" },
    { label: "Medicines", v: s.activeMedications, Icon: Pill, testId: "stat-medicines" },
    { label: "Visits", v: s.visits, Icon: Users, testId: "stat-visits" },
  ];
  return (
    <section data-testid="section-stats">
      <SectionHeader title={section.title || "At a glance"} />
      <div className="grid grid-cols-4 gap-2">
        {cells.map(({ label, v, testId }) => (
          <Card key={label} className="px-2 py-3 text-center">
            <div className="text-[18px] font-semibold tabular-nums text-ink" data-testid={testId}>{v}</div>
            <div className="truncate text-[12px] text-ink-3">{label}</div>
          </Card>
        ))}
      </div>
    </section>
  );
}

/** Primary blocks render in a fixed order at the top of home. */
export const PRIMARY_RENDERERS: Record<string, (p: SectionProps) => React.ReactNode> = {
  schedule: NextUp,
  quick_actions: QuickActions,
  pulse_line: PulsePreview,
};

/** Secondary blocks render below, in the order set by the UI config. */
export const SECONDARY_RENDERERS: Record<string, (p: SectionProps) => React.ReactNode> = {
  family: Family,
  records_glance: RecordsGlance,
  care_requests: CareRequests,
  stats: Stats,
  sponsor_banner: SponsorBanners,
};

export const SECTION_RENDERERS = { ...PRIMARY_RENDERERS, ...SECONDARY_RENDERERS };
