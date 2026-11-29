"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import {
  ArrowRight, Check, Plus, Pill, CalendarClock, FlaskConical, ListTodo, Footprints, UserPlus, Trash2, FileText,
  Sparkles, Stethoscope, FolderHeart, QrCode, Activity, Users,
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
import { BottomSheet, Chip, EmptyState, Field, PillButton, SectionHeader, errMsg, fieldCls, initials } from "./kit";
import { UrgencyBadge } from "@/components/ai/parts";

type SectionProps = { home: PatientHome; section: UiSection };

const TONES: Record<string, string> = {
  rose: "bg-[linear-gradient(135deg,#f53b2a_0%,#ff7a59_100%)] text-white",
  amber: "bg-[linear-gradient(135deg,#ffc83d_0%,#ffe08a_100%)] text-[#3a2a00]",
  sky: "bg-[linear-gradient(135deg,#dbeefb_0%,#f2f8fc_100%)] text-[#123047]",
  mint: "bg-[linear-gradient(135deg,#d7f1e2_0%,#f1faf4_100%)] text-[#143a25]",
};

function SponsorBanners({ home }: SectionProps) {
  if (!home.banners.length) return null;
  return (
    <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" data-testid="section-sponsor-banner">
      {home.banners.map((b) => {
        const inner = (
          <div className={cn("relative h-[136px] w-[82vw] max-w-[380px] shrink-0 snap-center overflow-hidden rounded-[26px] p-5", TONES[b.tone] || TONES.amber)}>
            <svg className="absolute -right-6 bottom-2 w-48 opacity-25" viewBox="0 0 120 24" fill="none"><path d="M0 12 H38 L44 4 L50 20 L56 2 L62 16 L66 12 H120" stroke="currentColor" strokeWidth="2" /></svg>
            {b.sponsor && <div className="text-[10px] uppercase tracking-[0.2em] opacity-70">With {b.sponsor}</div>}
            <div className="mt-1 font-domine text-[18px] font-bold leading-tight max-w-[85%]">{b.title}</div>
            <div className="mt-1 text-[12.5px] opacity-80 line-clamp-1">{b.subtitle}</div>
            <span className="absolute bottom-4 left-5 inline-flex items-center gap-1 text-[13px] font-semibold">{b.cta} <ArrowRight className="h-3.5 w-3.5" /></span>
          </div>
        );
        return b.href ? (
          <a key={b.id} href={b.href} data-testid={`banner-${b.id}`}>{inner}</a>
        ) : (
          <div key={b.id} data-testid={`banner-${b.id}`}>{inner}</div>
        );
      })}
    </div>
  );
}

const KIND_ICON: Record<string, typeof Pill> = { medication: Pill, appointment: CalendarClock, test: FlaskConical, task: ListTodo, activity: Footprints };

function ScheduleRow({ item }: { item: ScheduleItem }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState(item.status);
  const update = useUpdateScheduleItem({
    mutation: {
      onSuccess: () => qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() }),
      onError: () => setStatus(item.status),
    },
  });
  const del = useDeleteScheduleItem({ mutation: { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() }); qc.invalidateQueries({ queryKey: getListScheduleQueryKey() }); } } });
  const done = status === "done";
  const Icon = KIND_ICON[item.kind] || ListTodo;
  const toggle = () => {
    const next = done ? "pending" : "done";
    setStatus(next);
    update.mutate({ id: item.id, data: { status: next } });
  };
  return (
    <motion.li layout className={cn("group flex items-center gap-3 rounded-2xl px-3 py-3 transition-colors", done ? "bg-[#f4faf6]" : "bg-white")} data-testid={`row-schedule-${item.id}`}>
      <motion.button whileTap={{ scale: 0.8 }} onClick={toggle} className={cn("relative grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 transition-colors", done ? "border-[#2c9a5b] bg-[#2c9a5b]" : "border-[#f0d6cd] bg-white")} data-testid={`button-check-${item.id}`} aria-label="Mark done">
        <AnimatePresence>
          {done && (
            <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ type: "spring", stiffness: 500, damping: 18 }}>
              <Check className="h-4 w-4 text-white" strokeWidth={3} />
            </motion.span>
          )}
        </AnimatePresence>
        {done && <motion.span initial={{ scale: 1, opacity: 0.6 }} animate={{ scale: 2.2, opacity: 0 }} transition={{ duration: 0.6 }} className="absolute inset-0 rounded-full bg-[#2c9a5b]" />}
      </motion.button>
      <div className="min-w-0 flex-1">
        <div className={cn("text-[14.5px] font-medium truncate transition-all", done && "text-[#7d9a88] line-through decoration-[#2c9a5b]/50")}>{item.title}</div>
        <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <Icon className="h-3 w-3" />
          {format(parseISO(item.dueAt), "h:mm a")}
          {item.detail && <span className="truncate">· {item.detail}</span>}
          {item.source === "ai" && <span className="rounded-full bg-[#fff1cc] px-1.5 text-[10px] text-[#7a5a00]">AI</span>}
        </div>
      </div>
      <button onClick={() => del.mutate({ id: item.id })} className="opacity-0 group-hover:opacity-100 p-1.5 text-[#b9aaa2] hover:text-[#f53b2a] transition" aria-label="Delete" data-testid={`button-delete-schedule-${item.id}`}>
        <Trash2 className="h-4 w-4" />
      </button>
    </motion.li>
  );
}

function AddScheduleSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [kind, setKind] = useState<ScheduleKind>("task");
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
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Add to today" description="A medicine, a walk, a test — anything worth remembering.">
      <form onSubmit={submit} className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {(["medication", "appointment", "test", "task", "activity"] as ScheduleKind[]).map((k) => (
            <Chip key={k} active={kind === k} onClick={() => setKind(k)} testId={`chip-kind-${k}`}>{k}</Chip>
          ))}
        </div>
        <Field label="What"><input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Evening walk, 20 minutes" className={fieldCls} data-testid="input-schedule-title" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Time"><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={fieldCls} data-testid="input-schedule-time" /></Field>
          <Field label="Note"><input value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Optional" className={fieldCls} data-testid="input-schedule-detail" /></Field>
        </div>
        <PillButton type="submit" className="w-full py-3.5" disabled={create.isPending} testId="button-save-schedule">{create.isPending ? "Adding..." : "Add"}</PillButton>
      </form>
    </BottomSheet>
  );
}

function Schedule({ home, section }: SectionProps) {
  const [open, setOpen] = useState(false);
  const items = [...home.today].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const done = items.filter((i) => i.status === "done").length;
  return (
    <section data-testid="section-schedule">
      <SectionHeader
        eyebrow={format(new Date(), "EEEE, d MMM")}
        title={section.title || "Today"}
        action={<button onClick={() => setOpen(true)} className="grid h-9 w-9 place-items-center rounded-full bg-[#f53b2a] text-white shadow-[0_6px_16px_-6px_rgba(245,59,42,0.7)]" data-testid="button-add-schedule" aria-label="Add"><Plus className="h-4 w-4" /></button>}
      />
      {items.length > 0 && (
        <div className="mb-2 flex items-center gap-2 px-1">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#f3e6de]">
            <motion.div className="h-full rounded-full bg-[linear-gradient(90deg,#ffc83d,#f53b2a)]" initial={{ width: 0 }} animate={{ width: `${(done / items.length) * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
          </div>
          <span className="text-[12px] text-muted-foreground" data-testid="text-schedule-progress">{done}/{items.length}</span>
        </div>
      )}
      {items.length ? (
        <ul className="space-y-1.5 rounded-3xl bg-[#fbf3ee] p-1.5">{items.map((i) => <ScheduleRow key={i.id} item={i} />)}</ul>
      ) : (
        <EmptyState icon={CalendarClock} title="A clear day" body="Nothing scheduled. Add a medicine time or a gentle walk." action={<PillButton variant="soft" onClick={() => setOpen(true)} testId="button-empty-add-schedule"><Plus className="h-4 w-4" /> Add something</PillButton>} />
      )}
      <AddScheduleSheet open={open} onOpenChange={setOpen} />
    </section>
  );
}

function Family({ home, section }: SectionProps) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [relation, setRelation] = useState("Parent");
  const [permission, setPermission] = useState("view");
  const refresh = () => { qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() }); qc.invalidateQueries({ queryKey: getListFamilyQueryKey() }); };
  const add = useAddFamilyMember({
    mutation: {
      onSuccess: (m) => { refresh(); toast({ title: `${m.name} joined your circle` }); setIdentifier(""); setOpen(false); },
      onError: (e) => toast({ title: "Could not add", description: errMsg(e, "No PulseLine account found for that email or ID."), variant: "destructive" }),
    },
  });
  const remove = useRemoveFamilyMember({ mutation: { onSuccess: () => { refresh(); toast({ title: "Removed from circle" }); } } });
  return (
    <section data-testid="section-family">
      <SectionHeader title={section.title || "Care circle"} eyebrow="Family on PulseLine" />
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {home.family.map((f, i) => (
          <motion.div key={f.id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1, transition: { delay: i * 0.05 } }} className="group relative w-[124px] shrink-0 rounded-3xl bg-white border border-[#f1e4dc] p-3 text-center" data-testid={`card-family-${f.id}`}>
            <button onClick={() => remove.mutate({ id: f.id })} className="absolute right-2 top-2 rounded-full p-1 text-[#c9bab2] opacity-0 group-hover:opacity-100 hover:text-[#f53b2a]" aria-label="Remove" data-testid={`button-remove-family-${f.id}`}><Trash2 className="h-3.5 w-3.5" /></button>
            <div className={cn("mx-auto grid h-14 w-14 place-items-center rounded-full font-museo text-lg font-bold", i % 2 ? "bg-[#ffc83d] text-[#3a2a00]" : "bg-[#ffe1db] text-[#c4281a]")}>{initials(f.name)}</div>
            <div className="mt-2 text-[13.5px] font-semibold truncate">{f.name}</div>
            <div className="text-[11.5px] text-muted-foreground truncate">{f.relation}{f.age ? ` · ${f.age}` : ""}</div>
            {f.isCaregiver && <div className="mt-1 text-[10px] text-[#c4281a]">caregiver</div>}
          </motion.div>
        ))}
        <button onClick={() => setOpen(true)} className="grid w-[124px] shrink-0 place-items-center rounded-3xl border-2 border-dashed border-[#f0d6cd] p-3 text-[#c4281a]" data-testid="button-add-family">
          <div className="flex flex-col items-center gap-1.5"><UserPlus className="h-6 w-6" /><span className="text-[12.5px] font-medium">Add family</span></div>
        </button>
      </div>
      <BottomSheet open={open} onOpenChange={setOpen} title="Bring someone into your circle" description="They need a PulseLine account. Use their email or PulseLine ID.">
        <form onSubmit={(e) => { e.preventDefault(); add.mutate({ data: { identifier, relation, permission } }); }} className="space-y-4">
          <Field label="Email or PulseLine ID"><input required value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="papa@example.com or PL-XXXX" className={fieldCls} data-testid="input-family-identifier" /></Field>
          <Field label="They are your">
            <div className="flex flex-wrap gap-2">{["Parent", "Spouse", "Child", "Sibling", "Grandparent", "Other"].map((r) => <Chip key={r} active={relation === r} onClick={() => setRelation(r)} testId={`chip-relation-${r}`}>{r}</Chip>)}</div>
          </Field>
          <Field label="Access">
            <div className="flex gap-2"><Chip active={permission === "view"} onClick={() => setPermission("view")} testId="chip-permission-view">Can view</Chip><Chip active={permission === "manage"} onClick={() => setPermission("manage")} testId="chip-permission-manage">Can manage</Chip></div>
          </Field>
          <PillButton type="submit" className="w-full py-3.5" disabled={add.isPending} testId="button-submit-family">{add.isPending ? "Adding..." : "Add to circle"}</PillButton>
        </form>
      </BottomSheet>
    </section>
  );
}

function PulsePreview({ home, section }: SectionProps) {
  const events = (home.recentEvents ?? []).slice(0, 4);
  return (
    <section data-testid="section-pulse-line">
      <Link href="/app/timeline" className="block overflow-hidden rounded-[28px] bg-[#231f24] p-5 text-[#fbf5ef]" data-testid="link-pulse-line">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-[#ffc83d]">Your Pulse Line</div>
            <div className="font-domine text-[19px] font-bold mt-0.5">{section.title || "Your whole story, one line"}</div>
          </div>
          <ArrowRight className="h-5 w-5 text-[#ffc83d]" />
        </div>
        <svg viewBox="0 0 320 50" className="mt-3 w-full h-12" fill="none">
          <path d="M0 25 H70 L80 10 L90 40 L100 4 L110 34 L118 25 H190 L198 16 L206 30 L214 25 H320" stroke="#f53b2a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="8 6" className="animate-[pl-dash_8s_linear_infinite]" />
        </svg>
        {events.length ? (
          <ul className="mt-2 space-y-2">
            {events.map((e) => (
              <li key={e.id} className="flex items-center gap-3 text-[13px]">
                <span className={cn("h-2 w-2 rounded-full", e.severity === "critical" ? "bg-[#f53b2a]" : e.severity === "attention" ? "bg-[#ffc83d]" : "bg-[#8f8489]")} />
                <span className="flex-1 truncate">{e.title}</span>
                <span className="text-[11px] text-[#8f8489]">{format(parseISO(e.occurredAt), "d MMM")}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-[13px] text-[#cfc4bd]">Every visit, report and medicine will appear here.</div>
        )}
      </Link>
    </section>
  );
}

function RecordsGlance({ section }: SectionProps) {
  const { data } = useListRecords();
  const recs = (data ?? []).slice(0, 3);
  return (
    <section data-testid="section-records-glance">
      <SectionHeader title={section.title || "Recent records"} action={<Link href="/app/records" className="text-[13px] text-[#c4281a] font-medium" data-testid="link-all-records">All</Link>} />
      {recs.length ? (
        <div className="space-y-2">
          {recs.map((r) => (
            <Link key={r.id} href={`/app/records/${r.id}`} className="flex items-center gap-3 rounded-2xl bg-white border border-[#f1e4dc] p-3" data-testid={`link-record-${r.id}`}>
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#fff1ee] text-[#f53b2a]"><FileText className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium truncate">{r.title}</div>
                <div className="text-[12px] text-muted-foreground">{r.recordType.replace("_", " ")} · {format(parseISO(r.recordDate || r.createdAt), "d MMM yyyy")}</div>
              </div>
              {r.status !== "ready" && <span className="text-[11px] rounded-full bg-[#fff1cc] px-2 py-0.5 text-[#7a5a00]">{r.status}</span>}
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState icon={FolderHeart} title="No records yet" body="Snap a prescription or upload a lab report — PulseLine reads it for you." action={<Link href="/app/records" className="rounded-full bg-[#f53b2a] px-4 py-2 text-sm text-white" data-testid="link-upload-first">Upload</Link>} />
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
      <SectionHeader title={section.title || "Asked a hospital"} action={<Link href="/app/care" className="text-[13px] text-[#c4281a] font-medium" data-testid="link-all-care">All</Link>} />
      <div className="space-y-2">
        {reqs.map((r) => (
          <Link key={r.id} href="/app/care" className="block rounded-2xl bg-white border border-[#f1e4dc] p-3.5" data-testid={`link-care-${r.id}`}>
            <div className="flex items-center justify-between gap-2">
              {r.triage ? <UrgencyBadge urgency={r.triage.urgency} /> : <span />}
              <span className="text-[11px] text-muted-foreground">{r.status}</span>
            </div>
            <div className="mt-1.5 text-[13.5px] line-clamp-2">{r.message}</div>
          </Link>
        ))}
      </div>
    </section>
  );
}

const QA = [
  { href: "/app/ai", label: "Talk to PulseLine", Icon: Sparkles, cls: "bg-[#f53b2a] text-white" },
  { href: "/app/records", label: "Add a report", Icon: FolderHeart, cls: "bg-[#ffc83d] text-[#3a2a00]" },
  { href: "/app/care", label: "Ask a hospital", Icon: Stethoscope, cls: "bg-white text-[#231f24] border border-[#f1e4dc]" },
  { href: "/app/profile", label: "Pulse Card", Icon: QrCode, cls: "bg-white text-[#231f24] border border-[#f1e4dc]" },
];

function QuickActions({ section }: SectionProps) {
  return (
    <section data-testid="section-quick-actions">
      {section.title && <SectionHeader title={section.title} />}
      <div className="grid grid-cols-2 gap-2.5">
        {QA.map(({ href, label, Icon, cls }, i) => (
          <motion.div key={href} whileTap={{ scale: 0.96 }} className={i === 0 ? "col-span-2" : ""}>
            <Link href={href} className={cn("flex items-center gap-3 rounded-3xl p-4", cls, i === 0 && "py-5")} data-testid={`link-quick-${i}`}>
              <Icon className={cn(i === 0 ? "h-6 w-6" : "h-5 w-5")} />
              <span className={cn("font-medium", i === 0 ? "font-righteous text-lg" : "text-[14px]")}>{label}</span>
              {i === 0 && <ArrowRight className="ml-auto h-5 w-5" />}
            </Link>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

function Stats({ home, section }: SectionProps) {
  const s = home.stats;
  const cells = [
    { label: "Records", v: s.records, Icon: FileText },
    { label: "Medicines", v: s.activeMedications, Icon: Pill },
    { label: "Visits", v: s.visits, Icon: Users },
  ];
  return (
    <section data-testid="section-stats">
      {section.title && <SectionHeader title={section.title} />}
      <div className="grid grid-cols-[1.2fr_1fr] gap-2.5">
        <div className="rounded-3xl bg-[#fff6db] p-4">
          <div className="flex items-center gap-1.5 text-[12px] text-[#7a5a00]"><Activity className="h-3.5 w-3.5" /> Adherence</div>
          <div className="font-museo text-[40px] font-bold leading-none mt-2 text-[#231f24]" data-testid="text-adherence">{Math.round(s.adherencePercent)}<span className="text-xl">%</span></div>
          <div className="mt-3 h-1.5 rounded-full bg-[#f6e3a6] overflow-hidden"><motion.div className="h-full bg-[#f53b2a]" initial={{ width: 0 }} animate={{ width: `${s.adherencePercent}%` }} transition={{ duration: 1 }} /></div>
        </div>
        <div className="space-y-2">
          {cells.map(({ label, v, Icon }) => (
            <div key={label} className="flex items-center justify-between rounded-2xl bg-white border border-[#f1e4dc] px-3 py-2" data-testid={`stat-${label.toLowerCase()}`}>
              <span className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><Icon className="h-3.5 w-3.5" />{label}</span>
              <span className="font-museo font-bold text-[17px]">{v}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export const SECTION_RENDERERS: Record<string, (p: SectionProps) => React.ReactNode> = {
  sponsor_banner: SponsorBanners,
  schedule: Schedule,
  family: Family,
  pulse_line: PulsePreview,
  records_glance: RecordsGlance,
  care_requests: CareRequests,
  quick_actions: QuickActions,
  stats: Stats,
};
