"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Camera, FileText, Loader2, Pill, Plus, Trash2, Upload, ImageIcon, AlertCircle } from "lucide-react";
import {
  getListMedicationsQueryKey,
  getListRecordsQueryKey,
  getGetPatientHomeQueryKey,
  useCreateMedication,
  useDeleteMedication,
  useListMedications,
  useListRecords,
  useUpdateMedication,
  useUploadRecord,
  type RecordType,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { BottomSheet, Chip, EmptyState, ErrorState, Field, PillButton, Shimmer, errMsg, fieldCls } from "@/components/patient/kit";
import { Switch } from "@/components/ui/switch";

const TYPES: { id: RecordType; label: string }[] = [
  { id: "prescription", label: "Prescription" },
  { id: "lab_report", label: "Lab report" },
  { id: "imaging", label: "Scan / X-ray" },
  { id: "discharge_summary", label: "Discharge" },
  { id: "insurance", label: "Insurance" },
  { id: "other", label: "Other" },
];

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    queued: "bg-[#f4ece6] text-[#6b6066]",
    processing: "bg-[#fff1cc] text-[#7a5a00]",
    ready: "bg-[#e6f5ec] text-[#1f6b3f]",
    failed: "bg-[#ffe1d6] text-[#b2310c]",
  };
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", map[status])} data-testid={`status-${status}`}>
      {(status === "processing" || status === "queued") && <Loader2 className="h-3 w-3 animate-spin" />}
      {status === "failed" && <AlertCircle className="h-3 w-3" />}
      {status === "processing" ? "reading" : status}
    </span>
  );
}

function RecordsTab() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<RecordType>("lab_report");
  const records = useListRecords({
    query: {
      queryKey: getListRecordsQueryKey(),
      refetchInterval: (q) => ((q.state.data ?? []).some((r) => r.status === "queued" || r.status === "processing") ? 3000 : false),
    },
  });
  const upload = useUploadRecord({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getListRecordsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
        toast({ title: "Uploaded", description: "PulseLine is reading it now." });
        setFile(null); setTitle("");
      },
      onError: (e) => toast({ title: "Upload failed", description: errMsg(e), variant: "destructive" }),
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (file) upload.mutate({ data: { file, title: title || file.name, recordType: type } });
  };

  return (
    <div className="space-y-5">
      <input ref={fileRef} type="file" accept="image/*,application/pdf" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setTitle(f.name.replace(/\.[^.]+$/, "")); } e.target.value = ""; }} data-testid="input-file" />
      <motion.button whileTap={{ scale: 0.98 }} onClick={() => fileRef.current?.click()} className="relative w-full overflow-hidden rounded-[28px] bg-[linear-gradient(135deg,#ffc83d,#ffdf85)] p-5 text-left text-[#3a2a00]" data-testid="button-pick-file">
        <div className="flex items-center gap-4">
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/70"><Camera className="h-6 w-6" /></div>
          <div>
            <div className="font-domine font-bold text-lg">Snap or upload a report</div>
            <div className="text-[13px] opacity-75">Photo or PDF. We read it, summarise it, flag what matters.</div>
          </div>
        </div>
      </motion.button>

      <BottomSheet open={!!file} onOpenChange={(o) => !o && setFile(null)} title="Add this record" description={file?.name}>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Title"><input value={title} onChange={(e) => setTitle(e.target.value)} className={fieldCls} data-testid="input-record-title" /></Field>
          <Field label="What is it?">
            <div className="flex flex-wrap gap-2">{TYPES.map((t) => <Chip key={t.id} active={type === t.id} onClick={() => setType(t.id)} testId={`chip-type-${t.id}`}>{t.label}</Chip>)}</div>
          </Field>
          <PillButton type="submit" className="w-full py-3.5" disabled={upload.isPending} testId="button-upload">{upload.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Uploading</> : <><Upload className="h-4 w-4" /> Upload</>}</PillButton>
        </form>
      </BottomSheet>

      {records.isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Shimmer key={i} className="h-[72px]" />)}</div>
      ) : records.isError ? (
        <ErrorState onRetry={() => records.refetch()} />
      ) : !records.data?.length ? (
        <EmptyState icon={FileText} title="Your records live here" body="Every report you add becomes part of your Pulse Line — searchable, summarised, shareable with your doctor." />
      ) : (
        <div className="space-y-2">
          <AnimatePresence>
            {records.data.map((r, i) => (
              <motion.div key={r.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.03 } }}>
                <Link href={`/app/records/${r.id}`} className="flex items-center gap-3 rounded-2xl bg-white border border-[#f1e4dc] p-3" data-testid={`link-record-${r.id}`}>
                  <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#fff1ee] text-[#f53b2a]">{r.mimeType.startsWith("image") ? <ImageIcon className="h-5 w-5" /> : <FileText className="h-5 w-5" />}</div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-medium truncate">{r.title}</div>
                    <div className="text-[12px] text-muted-foreground truncate">{r.recordType.replace("_", " ")} · {format(parseISO(r.recordDate || r.createdAt), "d MMM yyyy")}{r.issuer ? ` · ${r.issuer}` : ""}</div>
                  </div>
                  <StatusPill status={r.status} />
                </Link>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

function MedicationsTab() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const meds = useListMedications();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", dosage: "", frequency: "", times: "08:00", instructions: "", prescribedBy: "" });
  const refresh = () => { qc.invalidateQueries({ queryKey: getListMedicationsQueryKey() }); qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() }); };
  const create = useCreateMedication({ mutation: { onSuccess: () => { refresh(); setOpen(false); setForm({ name: "", dosage: "", frequency: "", times: "08:00", instructions: "", prescribedBy: "" }); toast({ title: "Medicine added" }); }, onError: (e) => toast({ title: "Could not add", description: errMsg(e), variant: "destructive" }) } });
  const update = useUpdateMedication({ mutation: { onSuccess: refresh } });
  const del = useDeleteMedication({ mutation: { onSuccess: () => { refresh(); toast({ title: "Removed" }); } } });

  return (
    <div className="space-y-3">
      <PillButton onClick={() => setOpen(true)} className="w-full py-3" testId="button-add-medication"><Plus className="h-4 w-4" /> Add a medicine</PillButton>
      {meds.isLoading ? <div className="space-y-2">{[0, 1].map((i) => <Shimmer key={i} className="h-20" />)}</div>
        : meds.isError ? <ErrorState onRetry={() => meds.refetch()} />
        : !meds.data?.length ? <EmptyState icon={Pill} title="No medicines yet" body="Add them here or upload a prescription — PulseLine will set reminders." />
        : meds.data.map((m) => (
          <motion.div layout key={m.id} className={cn("rounded-3xl border p-4 transition-colors", m.active ? "bg-white border-[#f1e4dc]" : "bg-[#f7f2ee] border-transparent")} data-testid={`card-medication-${m.id}`}>
            <div className="flex items-start gap-3">
              <div className={cn("grid h-10 w-10 place-items-center rounded-full", m.active ? "bg-[#ffc83d] text-[#3a2a00]" : "bg-[#ebe3dd] text-[#8b7f85]")}><Pill className="h-4 w-4" /></div>
              <div className="min-w-0 flex-1">
                <div className={cn("font-semibold text-[15px]", !m.active && "text-muted-foreground")}>{m.name} {m.dosage && <span className="font-normal text-muted-foreground">{m.dosage}</span>}</div>
                <div className="text-[12.5px] text-muted-foreground">{[m.frequency, m.times.join(", ")].filter(Boolean).join(" · ")}</div>
                {m.instructions && <div className="text-[12.5px] mt-1">{m.instructions}</div>}
                {m.prescribedBy && <div className="text-[11.5px] text-muted-foreground mt-0.5">By {m.prescribedBy}</div>}
              </div>
              <div className="flex flex-col items-end gap-2">
                <Switch checked={m.active} onCheckedChange={(v) => update.mutate({ id: m.id, data: { active: v } })} data-testid={`switch-medication-${m.id}`} />
                <button onClick={() => del.mutate({ id: m.id })} className="text-[#c9bab2] hover:text-[#f53b2a]" aria-label="Delete" data-testid={`button-delete-medication-${m.id}`}><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          </motion.div>
        ))}
      <BottomSheet open={open} onOpenChange={setOpen} title="Add a medicine">
        <form onSubmit={(e) => { e.preventDefault(); create.mutate({ data: { name: form.name, dosage: form.dosage || undefined, frequency: form.frequency || undefined, times: form.times.split(",").map((s) => s.trim()).filter(Boolean), instructions: form.instructions || undefined, prescribedBy: form.prescribedBy || undefined } }); }} className="space-y-3">
          <Field label="Name"><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Metformin" className={fieldCls} data-testid="input-med-name" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Dose"><input value={form.dosage} onChange={(e) => setForm({ ...form, dosage: e.target.value })} placeholder="500 mg" className={fieldCls} data-testid="input-med-dosage" /></Field>
            <Field label="How often"><input value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} placeholder="Twice daily" className={fieldCls} data-testid="input-med-frequency" /></Field>
          </div>
          <Field label="Times" hint="Comma separated, e.g. 08:00, 20:00"><input value={form.times} onChange={(e) => setForm({ ...form, times: e.target.value })} className={fieldCls} data-testid="input-med-times" /></Field>
          <Field label="Instructions"><input value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} placeholder="After food" className={fieldCls} data-testid="input-med-instructions" /></Field>
          <Field label="Prescribed by"><input value={form.prescribedBy} onChange={(e) => setForm({ ...form, prescribedBy: e.target.value })} placeholder="Dr. Meera Iyer" className={fieldCls} data-testid="input-med-prescriber" /></Field>
          <PillButton type="submit" className="w-full py-3.5" disabled={create.isPending} testId="button-save-medication">{create.isPending ? "Saving..." : "Save"}</PillButton>
        </form>
      </BottomSheet>
    </div>
  );
}

export default function RecordsPage() {
  const [tab, setTab] = useState<"records" | "meds">("records");
  return (
    <div className="pt-1 space-y-4">
      <h1 className="font-domine text-[26px] font-bold px-1">Records <span className="text-[#f53b2a]">&amp;</span> medicines</h1>
      <div className="flex rounded-full bg-[#f4e9e2] p-1">
        {(["records", "meds"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className="relative flex-1 rounded-full py-2 text-[13px] font-medium" data-testid={`tab-${t}`}>
            {tab === t && <motion.span layoutId="rec-tab" className="absolute inset-0 rounded-full bg-white shadow-sm" />}
            <span className={cn("relative", tab === t ? "text-[#c4281a]" : "text-[#7d7177]")}>{t === "records" ? "Health records" : "Medicines"}</span>
          </button>
        ))}
      </div>
      {tab === "records" ? <RecordsTab /> : <MedicationsTab />}
    </div>
  );
}
