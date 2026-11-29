"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ChevronDown, ExternalLink, FileText, Loader2, Pill, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import {
  getGetRecordQueryKey,
  getListRecordsQueryKey,
  useDeleteRecord,
  useGetRecord,
  useReanalyzeRecord,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Card, ErrorState, IconButton, ListGroup, PageHeader, PageSkeleton, SectionHeader, StatusBadge } from "@/components/patient/kit";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const FLAG_TONE: Record<string, "brand" | "info" | "sun" | "ink"> = { high: "brand", critical: "brand", low: "info" };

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
  const re = useReanalyzeRecord({ mutation: { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetRecordQueryKey(id) }); toast({ title: "Reading it again" }); } } });
  const del = useDeleteRecord({ mutation: { onSuccess: () => { qc.invalidateQueries({ queryKey: getListRecordsQueryKey() }); toast({ title: "Record deleted" }); router.push("/app/records"); } } });

  if (rec.isLoading) return <PageSkeleton />;
  if (rec.isError || !rec.data) return <ErrorState onRetry={() => rec.refetch()} />;
  const r = rec.data;
  const working = r.status === "queued" || r.status === "processing";

  return (
    <div className="space-y-4">
      <PageHeader
        back={{ href: "/app/records", label: "Records" }}
        title={<span data-testid="text-record-title">{r.title}</span>}
        meta={[r.recordType.replace(/_/g, " "), format(parseISO(r.recordDate || r.createdAt), "d MMM yyyy"), r.issuer].filter(Boolean).join(" · ")}
        action={
          <>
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

      {(r.fileUrl || r.extractedText) && (
        <ListGroup>
          {r.fileUrl && (
            <a href={r.fileUrl} target="_blank" rel="noreferrer" className="flex min-h-[56px] items-center gap-3 px-4 text-[15px] font-medium text-ink hover:bg-subtle/60" data-testid="link-open-file">
              <ExternalLink className="h-[18px] w-[18px] text-ink-3" /> Open file
            </a>
          )}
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
