"use client";

import { useState, type FormEvent } from "react";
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
import { BottomSheet, Chip, ChipRow, EmptyState, ErrorState, Field, ListGroup, ListRow, PageHeader, PillButton, RowsSkeleton, Segmented, StatusBadge, errMsg, fieldCls } from "@/components/patient/kit";
import { Switch } from "@/components/ui/switch";
import { MAX_FILES, SelectedFilesGrid, mergeFiles, useFilePickers } from "@/components/patient/record-files";

const TYPES: { id: RecordType; label: string }[] = [
  { id: "prescription", label: "Prescription" },
  { id: "lab_report", label: "Lab report" },
  { id: "imaging", label: "Scan / X-ray" },
  { id: "discharge_summary", label: "Discharge" },
  { id: "insurance", label: "Insurance" },
  { id: "other", label: "Other" },
];
const TYPE_LABEL: Record<string, string> = Object.fromEntries(TYPES.map((t) => [t.id, t.label]));

function StatusPill({ status }: { status: string }) {
  if (status === "ready") return null;
  const tone = status === "failed" ? "brand" : status === "processing" ? "sun" : "ink";
  return (
    <StatusBadge tone={tone} testId={`status-${status}`}>
      {(status === "processing" || status === "queued") && <Loader2 className="h-3 w-3 animate-spin" />}
      {status === "failed" && <AlertCircle className="h-3 w-3" />}
      {status === "processing" ? "Reading" : status === "queued" ? "Queued" : "Failed"}
    </StatusBadge>
  );
}

function RecordsTab({ onUpload }: { onUpload: () => void }) {
  const [filter, setFilter] = useState<RecordType | "all">("all");
  const records = useListRecords({
    query: {
      queryKey: getListRecordsQueryKey(),
      refetchInterval: (q) => ((q.state.data ?? []).some((r) => r.status === "queued" || r.status === "processing") ? 3000 : false),
    },
  });
  const list = records.data ?? [];
  const present = TYPES.filter((t) => list.some((r) => r.recordType === t.id));
  const shown = filter === "all" ? list : list.filter((r) => r.recordType === filter);

  if (records.isLoading) return <RowsSkeleton rows={5} />;
  if (records.isError) return <ErrorState onRetry={() => records.refetch()} />;
  if (!list.length) return <EmptyState icon={FileText} title="No records yet" action={<PillButton onClick={onUpload} testId="button-empty-upload"><Camera className="h-4 w-4" /> Upload</PillButton>} />;

  return (
    <div className="space-y-3">
      {present.length > 1 && (
        <ChipRow>
          <Chip active={filter === "all"} onClick={() => setFilter("all")} testId="chip-filter-all">All</Chip>
          {present.map((t) => <Chip key={t.id} active={filter === t.id} onClick={() => setFilter(t.id)} testId={`chip-filter-${t.id}`}>{t.label}</Chip>)}
        </ChipRow>
      )}
      <ListGroup>
        {shown.map((r) => (
          <ListRow
            key={r.id}
            href={`/app/records/${r.id}`}
            icon={r.mimeType.startsWith("image") ? ImageIcon : FileText}
            title={r.title}
            subtitle={[TYPE_LABEL[r.recordType] ?? r.recordType, format(parseISO(r.recordDate || r.createdAt), "d MMM yyyy"), (r.pageCount ?? 1) > 1 ? `${r.pageCount} files` : null, r.issuer].filter(Boolean).join(" · ")}
            trailing={<StatusPill status={r.status} />}
            testId={`link-record-${r.id}`}
          />
        ))}
      </ListGroup>
    </div>
  );
}

function MedicationsTab({ addOpen, setAddOpen }: { addOpen: boolean; setAddOpen: (o: boolean) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const meds = useListMedications();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState({ name: "", dosage: "", frequency: "", times: "08:00", instructions: "", prescribedBy: "" });
  const refresh = () => { qc.invalidateQueries({ queryKey: getListMedicationsQueryKey() }); qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() }); };
  const create = useCreateMedication({ mutation: { onSuccess: () => { refresh(); setAddOpen(false); setForm({ name: "", dosage: "", frequency: "", times: "08:00", instructions: "", prescribedBy: "" }); toast({ title: "Medicine added" }); }, onError: (e) => toast({ title: "Could not add", description: errMsg(e), variant: "destructive" }) } });
  const update = useUpdateMedication({ mutation: { onSuccess: refresh } });
  const del = useDeleteMedication({ mutation: { onSuccess: () => { refresh(); setSelectedId(null); toast({ title: "Removed" }); } } });
  const selected = meds.data?.find((m) => m.id === selectedId) ?? null;

  return (
    <div className="space-y-3">
      {meds.isLoading ? <RowsSkeleton rows={3} />
        : meds.isError ? <ErrorState onRetry={() => meds.refetch()} />
        : !meds.data?.length ? <EmptyState icon={Pill} title="No medicines yet" action={<PillButton onClick={() => setAddOpen(true)} testId="button-empty-add-medication"><Plus className="h-4 w-4" /> Add</PillButton>} />
        : (
          <ListGroup>
            {meds.data.map((m) => (
              <ListRow
                key={m.id}
                onClick={() => setSelectedId(m.id)}
                icon={Pill}
                tone={m.active ? "sun" : "ink"}
                title={<span className={cn(!m.active && "text-ink-3")}>{m.name}{m.dosage ? <span className="font-normal text-ink-3"> {m.dosage}</span> : null}</span>}
                subtitle={[m.frequency, m.times.join(", ")].filter(Boolean).join(" · ") || undefined}
                trailing={!m.active ? <StatusBadge>Paused</StatusBadge> : undefined}
                testId={`card-medication-${m.id}`}
              />
            ))}
          </ListGroup>
        )}

      <BottomSheet open={!!selected} onOpenChange={(o) => !o && setSelectedId(null)} title={selected ? `${selected.name}${selected.dosage ? ` ${selected.dosage}` : ""}` : ""}>
        {selected && (
          <div className="space-y-4">
            <dl className="divide-y divide-line rounded-2xl border border-line">
              {[
                ["Schedule", [selected.frequency, selected.times.join(", ")].filter(Boolean).join(" · ")],
                ["Instructions", selected.instructions],
                ["Prescribed by", selected.prescribedBy],
              ].filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-4 px-4 py-3">
                  <dt className="text-[13px] text-ink-3">{k}</dt>
                  <dd className="text-right text-[14px] text-ink">{v}</dd>
                </div>
              ))}
              <label className="flex min-h-12 items-center justify-between gap-4 px-4 py-2">
                <span className="text-[14px] text-ink">Reminders</span>
                <Switch checked={selected.active} onCheckedChange={(v) => update.mutate({ id: selected.id, data: { active: v } })} data-testid={`switch-medication-${selected.id}`} />
              </label>
            </dl>
            <PillButton variant="outline" className="w-full text-brand-ink" onClick={() => del.mutate({ id: selected.id })} disabled={del.isPending} testId={`button-delete-medication-${selected.id}`}><Trash2 className="h-4 w-4" /> Remove</PillButton>
          </div>
        )}
      </BottomSheet>

      <BottomSheet open={addOpen} onOpenChange={setAddOpen} title="Add medicine">
        <form onSubmit={(e) => { e.preventDefault(); create.mutate({ data: { name: form.name, dosage: form.dosage || undefined, frequency: form.frequency || undefined, times: form.times.split(",").map((s) => s.trim()).filter(Boolean), instructions: form.instructions || undefined, prescribedBy: form.prescribedBy || undefined } }); }} className="space-y-3">
          <Field label="Name"><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Metformin" className={fieldCls} data-testid="input-med-name" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Dose"><input value={form.dosage} onChange={(e) => setForm({ ...form, dosage: e.target.value })} placeholder="500 mg" className={fieldCls} data-testid="input-med-dosage" /></Field>
            <Field label="Frequency"><input value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} placeholder="Twice daily" className={fieldCls} data-testid="input-med-frequency" /></Field>
          </div>
          <Field label="Times"><input value={form.times} onChange={(e) => setForm({ ...form, times: e.target.value })} placeholder="08:00, 20:00" className={fieldCls} data-testid="input-med-times" /></Field>
          <Field label="Instructions"><input value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} placeholder="After food" className={fieldCls} data-testid="input-med-instructions" /></Field>
          <Field label="Prescribed by"><input value={form.prescribedBy} onChange={(e) => setForm({ ...form, prescribedBy: e.target.value })} placeholder="Optional" className={fieldCls} data-testid="input-med-prescriber" /></Field>
          <PillButton type="submit" size="lg" className="w-full" disabled={create.isPending} testId="button-save-medication">{create.isPending ? "Saving..." : "Save"}</PillButton>
        </form>
      </BottomSheet>
    </div>
  );
}

export default function RecordsPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [tab, setTab] = useState<"records" | "meds">("records");
  const [medOpen, setMedOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<RecordType>("lab_report");
  const close = () => { setSheetOpen(false); setFiles([]); setTitle(""); };
  const upload = useUploadRecord({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getListRecordsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
        toast({ title: "Uploaded", description: "Reading it now" });
        close();
      },
      onError: (e) => toast({ title: "Upload failed", description: errMsg(e), variant: "destructive" }),
    },
  });
  const addPicked = (picked: FileList) => {
    const { files: next, skipped } = mergeFiles(files, picked, MAX_FILES);
    if (skipped) toast({ title: "Some files were skipped", description: skipped, variant: "destructive" });
    if (!next.length) return;
    if (!files.length && !title) setTitle(next[0]!.name.replace(/\.[^.]+$/, ""));
    setFiles(next);
    setSheetOpen(true);
  };
  const pickers = useFilePickers(addPicked);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (files.length) upload.mutate({ data: { files, title: title || files[0]!.name, recordType: type } });
  };
  const pick = () => pickers.openGallery();

  return (
    <div>
      <PageHeader
        title="Records"
        action={
          tab === "records"
            ? <PillButton size="sm" onClick={pick} testId="button-pick-file"><Camera className="h-4 w-4" /> Upload</PillButton>
            : <PillButton size="sm" onClick={() => setMedOpen(true)} testId="button-add-medication"><Plus className="h-4 w-4" /> Add</PillButton>
        }
      />
      {pickers.inputs}
      <div className="mb-4">
        <Segmented<"records" | "meds"> layoutId="rec-tab" value={tab} onChange={setTab} options={[{ value: "records", label: "Records" }, { value: "meds", label: "Medicines" }]} />
      </div>
      {tab === "records" ? <RecordsTab onUpload={pick} /> : <MedicationsTab addOpen={medOpen} setAddOpen={setMedOpen} />}

      <BottomSheet open={sheetOpen} onOpenChange={(o) => { if (!o && !upload.isPending) close(); }} title="Add record" description={`Up to ${MAX_FILES} photos or PDFs, 20 MB each. All pages are read together as one record.`}>
        <form onSubmit={submit} className="space-y-4">
          <SelectedFilesGrid
            files={files}
            onRemove={(i) => setFiles((f) => f.filter((_, j) => j !== i))}
            onAddFiles={pickers.openGallery}
            onCamera={pickers.openCamera}
          />
          <Field label="Title"><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={fieldCls} data-testid="input-record-title" /></Field>
          <Field label="Type">
            <div className="flex flex-wrap gap-2">{TYPES.map((t) => <Chip key={t.id} active={type === t.id} onClick={() => setType(t.id)} testId={`chip-type-${t.id}`}>{t.label}</Chip>)}</div>
          </Field>
          <PillButton type="submit" size="lg" className="w-full" disabled={upload.isPending || !files.length} testId="button-upload">
            {upload.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Uploading {files.length} {files.length === 1 ? "file" : "files"}</> : <><Upload className="h-4 w-4" /> Upload {files.length > 1 ? `${files.length} files` : ""}</>}
          </PillButton>
        </form>
      </BottomSheet>
    </div>
  );
}
