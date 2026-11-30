"use client";

import { useState, type FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ChevronDown, FileText, ImagePlus, Loader2, Pencil, Pill, RefreshCw, Sparkles, Trash2, Upload, X } from "lucide-react";
import {
  getGetRecordQueryKey,
  getListRecordsQueryKey,
  getGetPatientHomeQueryKey,
  useAddRecordPages,
  useDeleteRecord,
  useDeleteRecordPage,
  useGetRecord,
  useReanalyzeRecord,
  useUpdateRecord,
  type RecordType,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { BottomSheet, Card, Chip, ErrorState, Field, IconButton, ListGroup, PageHeader, PageSkeleton, PillButton, SectionHeader, StatusBadge, errMsg, fieldCls } from "@/components/patient/kit";
import { MAX_FILES, SelectedFilesGrid, formatBytes, mergeFiles, useFilePickers } from "@/components/patient/record-files";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const FLAG_TONE: Record<string, "brand" | "info" | "sun" | "ink"> = { high: "brand", critical: "brand", low: "info" };
const TYPES: { id: RecordType; label: string }[] = [
  { id: "prescription", label: "Prescription" },
  { id: "lab_report", label: "Lab report" },
  { id: "imaging", label: "Scan / X-ray" },
  { id: "discharge_summary", label: "Discharge" },
  { id: "insurance", label: "Insurance" },
  { id: "other", label: "Other" },
];

export default function RecordDetailPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);
  const router = useRouter();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [showText, setShowText] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const rec = useGetRecord(id, {
    query: {
      enabled: !!id,
      queryKey: getGetRecordQueryKey(id),
      refetchInterval: (q) => (q.state.data && (q.state.data.status === "queued" || q.state.data.status === "processing") ? 3000 : false),
    },
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getGetRecordQueryKey(id) });
    qc.invalidateQueries({ queryKey: getListRecordsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
  };
  const onError = (title: string) => (e: unknown) => toast({ title, description: errMsg(e), variant: "destructive" });
  const re = useReanalyzeRecord({ mutation: { onSuccess: () => { refresh(); toast({ title: "Reading it again" }); } } });
  const del = useDeleteRecord({ mutation: { onSuccess: () => { qc.invalidateQueries({ queryKey: getListRecordsQueryKey() }); toast({ title: "Record deleted" }); router.push("/app/records"); }, onError: onError("Could not delete") } });

  // Edit details
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState({ title: "", recordType: "other" as RecordType, recordDate: "", issuer: "" });
  const update = useUpdateRecord({ mutation: { onSuccess: () => { refresh(); setEditOpen(false); toast({ title: "Saved" }); }, onError: onError("Could not save") } });

  // Add / remove files
  const [adding, setAdding] = useState<File[]>([]);
  const [removePage, setRemovePage] = useState<{ id: number; name: string } | null>(null);
  const addPages = useAddRecordPages({ mutation: { onSuccess: () => { refresh(); setAdding([]); toast({ title: "Files added", description: "Reading the record again" }); }, onError: onError("Upload failed") } });
  const delPage = useDeleteRecordPage({ mutation: { onSuccess: () => { refresh(); setRemovePage(null); toast({ title: "File removed", description: "Reading the record again" }); }, onError: onError("Could not remove") } });
  const room = Math.max(0, MAX_FILES - (rec.data?.pages?.length ?? 0));
  const pickers = useFilePickers((picked) => {
    const { files, skipped } = mergeFiles(adding, picked, room);
    if (skipped) toast({ title: "Some files were skipped", description: skipped, variant: "destructive" });
    setAdding(files);
  });

  if (rec.isLoading) return <PageSkeleton />;
  if (rec.isError || !rec.data) return <ErrorState onRetry={() => rec.refetch()} />;
  const r = rec.data;
  const working = r.status === "queued" || r.status === "processing";
  const pages = r.pages ?? [];
  const legacy = pages.some((p) => p.id === 0);
  const openEdit = () => {
    setForm({ title: r.title, recordType: r.recordType, recordDate: r.recordDate ? r.recordDate.slice(0, 10) : "", issuer: r.issuer ?? "" });
    setEditOpen(true);
  };
  const saveEdit = (e: FormEvent) => {
    e.preventDefault();
    update.mutate({ id, data: { title: form.title.trim(), recordType: form.recordType, recordDate: form.recordDate || null, issuer: form.issuer.trim() || null } });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        back={{ href: "/app/records", label: "Records" }}
        title={<span data-testid="text-record-title">{r.title}</span>}
        meta={[r.recordType.replace(/_/g, " "), format(parseISO(r.recordDate || r.createdAt), "d MMM yyyy"), r.issuer].filter(Boolean).join(" · ")}
        action={
          <>
            <IconButton icon={Pencil} label="Edit details" variant="soft" onClick={openEdit} testId="button-edit-record" />
            <IconButton icon={RefreshCw} label="Read again" variant="soft" onClick={() => re.mutate({ id })} testId="button-reanalyze" className={cn((re.isPending || working) && "pointer-events-none opacity-50")} />
            <IconButton icon={Trash2} label="Delete record" variant="soft" onClick={() => setConfirm(true)} testId="button-delete-record" />
          </>
        }
      />
      {r.tags?.length ? <div className="flex flex-wrap gap-1.5">{r.tags.map((t) => <StatusBadge key={t}>{t}</StatusBadge>)}</div> : null}

      {working && (
        <div className="flex items-center gap-3 rounded-2xl bg-warn-soft px-4 py-3 text-[14px] text-warn" data-testid="status-processing">
          <Loader2 className="h-4 w-4 animate-spin" /> Reading this record
        </div>
      )}
      {r.status === "failed" && <ErrorState message={r.error || "Couldn't read this file."} onRetry={() => re.mutate({ id })} />}

      {r.aiSummary && (
        <Card className="p-4" testId="card-ai-summary">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-brand-ink"><Sparkles className="h-4 w-4" /> Summary</div>
          <p className="mt-1.5 text-[15px] leading-relaxed text-ink">{r.aiSummary}</p>
        </Card>
      )}

      {!!r.findings?.length && (
        <section>
          <SectionHeader title="Findings" />
          <ListGroup testId="table-findings">
            {r.findings.map((f, i) => (
              <div key={i} className="flex min-h-[56px] items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-medium text-ink">{f.label}</div>
                  {f.referenceRange && <div className="truncate text-[12px] text-ink-3">Range {f.referenceRange}</div>}
                </div>
                <div className="shrink-0 text-right text-[15px] font-semibold tabular-nums text-ink">{f.value}<span className="text-[12px] font-normal text-ink-3"> {f.unit}</span></div>
                {f.flag && f.flag !== "normal" && <StatusBadge tone={FLAG_TONE[f.flag] ?? "ink"}>{f.flag}</StatusBadge>}
              </div>
            ))}
          </ListGroup>
        </section>
      )}

      {!!r.medicationsDetected?.length && (
        <section>
          <SectionHeader title="Medicines" />
          <div className="flex flex-wrap gap-2">{r.medicationsDetected.map((m) => <span key={m} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-warn-soft px-3 text-[14px] text-warn"><Pill className="h-3.5 w-3.5" />{m}</span>)}</div>
        </section>
      )}

      <section>
        <SectionHeader
          title={`Files (${pages.length})`}
          action={!legacy && room > 0 && !working ? (
            <button onClick={pickers.openGallery} className="tap inline-flex items-center gap-1 text-[14px] font-medium text-brand-ink" data-testid="button-add-pages">
              <ImagePlus className="h-4 w-4" /> Add
            </button>
          ) : undefined}
        />
        {pickers.inputs}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="grid-record-pages">
          {pages.map((p, i) => (
            <div key={p.id || "legacy"} className="relative aspect-square overflow-hidden rounded-xl border border-line bg-subtle">
              <a href={p.url} target="_blank" rel="noreferrer" className="block h-full w-full" data-testid={`link-page-${i}`} aria-label={`Open ${p.fileName}`}>
                {p.thumbUrl ? (
                  <img src={p.thumbUrl} alt={p.fileName} loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center">
                    <FileText className="h-6 w-6 text-ink-3" />
                    <span className="line-clamp-2 break-all text-[11px] leading-tight text-ink-3">{p.fileName}</span>
                  </div>
                )}
                <span className="absolute bottom-1 left-1 rounded-md bg-ink/70 px-1.5 py-0.5 text-[10px] font-medium text-white">{i + 1} · {formatBytes(p.sizeBytes)}</span>
              </a>
              {pages.length > 1 && !working && (
                <button
                  onClick={() => setRemovePage({ id: p.id, name: p.fileName })}
                  aria-label={`Remove ${p.fileName}`}
                  className="tap absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-ink/70 text-white"
                  data-testid={`button-remove-page-${i}`}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
        {legacy && <p className="mt-2 text-[13px] text-ink-3">This older record holds one file. Upload more pages as a new record.</p>}
      </section>

      {r.extractedText && (
        <ListGroup>
          {r.extractedText && (
            <div>
              <button onClick={() => setShowText((s) => !s)} aria-expanded={showText} className="flex min-h-[56px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-ink hover:bg-subtle/60" data-testid="button-toggle-ocr">
                <FileText className="h-[18px] w-[18px] text-ink-3" /> <span className="flex-1">Original text</span> <ChevronDown className={cn("h-4 w-4 text-ink-3 transition-transform", showText && "rotate-180")} />
              </button>
              {showText && <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap break-words px-4 pb-4 font-mono text-[12px] text-ink-3">{r.extractedText}</pre>}
            </div>
          )}
        </ListGroup>
      )}

      <BottomSheet open={editOpen} onOpenChange={setEditOpen} title="Edit record">
        <form onSubmit={saveEdit} className="space-y-4">
          <Field label="Title"><input required maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={fieldCls} data-testid="input-edit-title" /></Field>
          <Field label="Type">
            <div className="flex flex-wrap gap-2">{TYPES.map((t) => <Chip key={t.id} active={form.recordType === t.id} onClick={() => setForm({ ...form, recordType: t.id })} testId={`chip-edit-type-${t.id}`}>{t.label}</Chip>)}</div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date"><input type="date" value={form.recordDate} onChange={(e) => setForm({ ...form, recordDate: e.target.value })} className={fieldCls} data-testid="input-edit-date" /></Field>
            <Field label="Hospital / lab"><input maxLength={120} value={form.issuer} onChange={(e) => setForm({ ...form, issuer: e.target.value })} placeholder="Optional" className={fieldCls} data-testid="input-edit-issuer" /></Field>
          </div>
          <PillButton type="submit" size="lg" className="w-full" disabled={update.isPending || !form.title.trim()} testId="button-save-record">{update.isPending ? "Saving..." : "Save"}</PillButton>
        </form>
      </BottomSheet>

      <BottomSheet open={adding.length > 0} onOpenChange={(o) => { if (!o && !addPages.isPending) setAdding([]); }} title="Add to this record" description={`This record can take ${room} more ${room === 1 ? "file" : "files"} (20 MB each). It will be read again.`}>
        <div className="space-y-4">
          <SelectedFilesGrid files={adding} room={room} onRemove={(i) => setAdding((f) => f.filter((_, j) => j !== i))} onAddFiles={pickers.openGallery} onCamera={pickers.openCamera} />
          <PillButton size="lg" className="w-full" disabled={addPages.isPending || !adding.length} onClick={() => addPages.mutate({ id, data: { files: adding } })} testId="button-upload-pages">
            {addPages.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Uploading</> : <><Upload className="h-4 w-4" /> Add {adding.length} {adding.length === 1 ? "file" : "files"}</>}
          </PillButton>
        </div>
      </BottomSheet>

      <AlertDialog open={!!removePage} onOpenChange={(o) => !o && setRemovePage(null)}>
        <AlertDialogContent className="pl-app max-w-[calc(100vw-32px)] rounded-3xl sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-domine">Remove this file?</AlertDialogTitle>
            <AlertDialogDescription>{removePage?.name} will be deleted and the record read again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 rounded-full" data-testid="button-cancel-remove-page">Cancel</AlertDialogCancel>
            <AlertDialogAction className="h-11 rounded-full bg-[#f53b2a] hover:bg-[#e2301f]" onClick={() => removePage && delPage.mutate({ id, pageId: removePage.id })} data-testid="button-confirm-remove-page">Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent className="pl-app max-w-[calc(100vw-32px)] rounded-3xl sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-domine">Delete this record?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 rounded-full" data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
            <AlertDialogAction className="h-11 rounded-full bg-[#f53b2a] hover:bg-[#e2301f]" onClick={() => del.mutate({ id })} data-testid="button-confirm-delete">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
