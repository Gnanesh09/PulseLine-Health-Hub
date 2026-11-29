"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ArrowLeft, ChevronDown, ExternalLink, Loader2, Pill, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import {
  getGetRecordQueryKey,
  getListRecordsQueryKey,
  useDeleteRecord,
  useGetRecord,
  useReanalyzeRecord,
} from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { ErrorState, PageSkeleton, PillButton } from "@/components/patient/kit";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const FLAG: Record<string, string> = {
  normal: "bg-[#e6f5ec] text-[#1f6b3f]",
  high: "bg-[#ffe1d6] text-[#b2310c]",
  low: "bg-[#e3effa] text-[#1d4f7a]",
  critical: "bg-[#d91f10] text-white",
};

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
    <div className="space-y-5 pt-1">
      <Link href="/app/records" className="inline-flex items-center gap-1 text-[13px] text-muted-foreground" data-testid="link-back"><ArrowLeft className="h-4 w-4" /> Records</Link>
      <div>
        <div className="text-[11px] uppercase tracking-[0.18em] text-[#c4281a]">{r.recordType.replace("_", " ")}</div>
        <h1 className="font-domine text-[24px] font-bold leading-tight" data-testid="text-record-title">{r.title}</h1>
        <div className="text-[13px] text-muted-foreground mt-1">{format(parseISO(r.recordDate || r.createdAt), "d MMMM yyyy")}{r.issuer ? ` · ${r.issuer}` : ""}</div>
        {r.tags?.length ? <div className="mt-2 flex flex-wrap gap-1.5">{r.tags.map((t) => <span key={t} className="rounded-full bg-[#f4ece6] px-2.5 py-0.5 text-[12px]">{t}</span>)}</div> : null}
      </div>

      {working && (
        <div className="flex items-center gap-3 rounded-3xl bg-[#fff6db] p-4 text-[#5c4300]" data-testid="status-processing">
          <Loader2 className="h-5 w-5 animate-spin" /> PulseLine is reading this record. It usually takes under a minute.
        </div>
      )}
      {r.status === "failed" && <ErrorState message={r.error || "We couldn't read this file."} onRetry={() => re.mutate({ id })} />}

      {r.aiSummary && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-[28px] bg-[#231f24] p-5 text-[#fbf5ef]" data-testid="card-ai-summary">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.18em] text-[#ffc83d]"><Sparkles className="h-3.5 w-3.5" /> In plain words</div>
          <p className="mt-2 text-[15px] leading-relaxed">{r.aiSummary}</p>
        </motion.div>
      )}

      {!!r.findings?.length && (
        <section>
          <h2 className="font-domine font-bold mb-2 px-1">Findings</h2>
          <div className="overflow-hidden rounded-3xl border border-[#f1e4dc] bg-white divide-y divide-[#f4ebe5]" data-testid="table-findings">
            {r.findings.map((f, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium">{f.label}</div>
                  {f.referenceRange && <div className="text-[11.5px] text-muted-foreground">Range {f.referenceRange}</div>}
                </div>
                <div className="text-right font-museo font-bold text-[15px]">{f.value}<span className="text-[11px] font-normal text-muted-foreground"> {f.unit}</span></div>
                {f.flag && <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold uppercase", FLAG[f.flag] || FLAG.normal)}>{f.flag}</span>}
              </div>
            ))}
          </div>
        </section>
      )}

      {!!r.medicationsDetected?.length && (
        <section>
          <h2 className="font-domine font-bold mb-2 px-1">Medicines found</h2>
          <div className="flex flex-wrap gap-2">{r.medicationsDetected.map((m) => <span key={m} className="inline-flex items-center gap-1.5 rounded-full bg-[#fff6db] px-3 py-1.5 text-[13px] text-[#5c4300]"><Pill className="h-3.5 w-3.5" />{m}</span>)}</div>
        </section>
      )}

      {r.extractedText && (
        <div className="rounded-3xl bg-[#faf4ef]">
          <button onClick={() => setShowText((s) => !s)} className="flex w-full items-center justify-between px-4 py-3 text-[13px] font-medium" data-testid="button-toggle-ocr">
            Original text <ChevronDown className={cn("h-4 w-4 transition-transform", showText && "rotate-180")} />
          </button>
          {showText && <pre className="px-4 pb-4 whitespace-pre-wrap text-[12px] text-muted-foreground font-mono max-h-80 overflow-y-auto">{r.extractedText}</pre>}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {r.fileUrl && <a href={r.fileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#efe2da] px-4 py-2.5 text-sm" data-testid="link-open-file"><ExternalLink className="h-4 w-4" /> Open file</a>}
        <PillButton variant="soft" onClick={() => re.mutate({ id })} disabled={re.isPending || working} testId="button-reanalyze"><RefreshCw className={cn("h-4 w-4", re.isPending && "animate-spin")} /> Read again</PillButton>
        <PillButton variant="ghost" onClick={() => setConfirm(true)} testId="button-delete-record"><Trash2 className="h-4 w-4" /> Delete</PillButton>
      </div>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-domine">Delete this record?</AlertDialogTitle>
            <AlertDialogDescription>It will be removed from your Pulse Line. This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full" data-testid="button-cancel-delete">Keep it</AlertDialogCancel>
            <AlertDialogAction className="rounded-full bg-[#f53b2a]" onClick={() => del.mutate({ id })} data-testid="button-confirm-delete">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
