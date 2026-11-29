"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { format } from "date-fns";
import {
  ArrowLeft, AlertTriangle, HeartPulse, Pill as PillIcon, FileText, History, Sparkles, RefreshCw, Loader2, Plus, X, CheckCircle2,
  Droplet, ShieldAlert, HelpCircle, FlaskConical, Lock, Save,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetEncounter, useUpdateEncounter, useCloseEncounter, useRefreshEncounterSummary, getGetEncounterQueryKey, getListEncountersQueryKey, getGetOrgDashboardQueryKey,
} from "@workspace/api-client-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Panel, Pill, PageSkeleton, ErrorState, btn, field, statusTone, errMsg } from "@/components/org/kit";
import { AskAi } from "@/components/org/ask-ai";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export default function EncounterPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const qc = useQueryClient();
  const { toast } = useToast();
  const q = useGetEncounter(id, {
    query: {
      enabled: !!id,
      queryKey: getGetEncounterQueryKey(id),
      refetchInterval: (query) => {
        const s = query.state.data?.encounter.summaryStatus;
        return s === "queued" || s === "running" ? 3000 : false;
      },
    },
  });
  const update = useUpdateEncounter();
  const close = useCloseEncounter();
  const refresh = useRefreshEncounterSummary();

  const [notes, setNotes] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [rx, setRx] = useState<string[]>([]);
  const [rxDraft, setRxDraft] = useState("");
  const [confirmClose, setConfirmClose] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const initFor = useRef<number | null>(null);

  const enc = q.data?.encounter;
  useEffect(() => {
    if (enc && initFor.current !== enc.id) {
      initFor.current = enc.id;
      setNotes(enc.notes ?? "");
      setDiagnosis(enc.diagnosis ?? "");
      setFollowUp(enc.followUp ?? "");
      setRx(enc.prescriptions ?? []);
    }
  }, [enc]);

  if (q.isLoading) return <PageSkeleton />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;

  const { encounter: e, patient: p, brief, records, medications, timeline, previousVisits } = q.data;
  const closed = e.status === "closed";
  const generating = e.summaryStatus === "queued" || e.summaryStatus === "running";
  const payload = { notes, diagnosis, followUp, prescriptions: rx };

  const save = () =>
    update.mutate({ id, data: payload }, {
      onSuccess: (u) => { setSavedAt(new Date()); qc.setQueryData(getGetEncounterQueryKey(id), (old: typeof q.data) => (old ? { ...old, encounter: { ...old.encounter, ...u } } : old)); toast({ title: "Visit notes saved" }); },
      onError: (err) => toast({ title: "Could not save", description: errMsg(err), variant: "destructive" }),
    });

  const doClose = () =>
    close.mutate({ id, data: payload }, {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetEncounterQueryKey(id) });
        qc.invalidateQueries({ queryKey: getListEncountersQueryKey() });
        qc.invalidateQueries({ queryKey: getGetOrgDashboardQueryKey() });
        toast({ title: "Visit closed", description: `Saved to ${p.name}'s Pulse Line.` });
      },
      onError: (err) => toast({ title: "Could not close", description: errMsg(err), variant: "destructive" }),
    });

  const doRefresh = () => refresh.mutate({ id }, { onSuccess: () => qc.invalidateQueries({ queryKey: getGetEncounterQueryKey(id) }) });
  const addRx = () => { if (rxDraft.trim()) { setRx([...rx, rxDraft.trim()]); setRxDraft(""); } };

  const vitals = [
    p.age != null && `${p.age} yrs`,
    p.gender,
    p.bloodGroup && `Blood ${p.bloodGroup}`,
    p.heightCm && `${p.heightCm} cm`,
    p.weightKg && `${p.weightKg} kg`,
    p.city,
    p.language,
  ].filter(Boolean) as string[];

  const BriefList = ({ items, icon: Icon, tone }: { items: string[]; icon: typeof Sparkles; tone: string }) =>
    items.length ? (
      <ul className="space-y-1.5">{items.map((x, i) => <li key={i} className="flex gap-2 text-sm leading-snug"><Icon className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", tone)} /><span>{x}</span></li>)}</ul>
    ) : <p className="text-sm text-muted-foreground">None noted</p>;

  return (
    <div>
      <Link href="/org/encounters" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" data-testid="link-back"><ArrowLeft className="h-4 w-4" /> Visits</Link>

      {/* Patient header */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mb-5 rounded-[24px] border border-[#f1e3da] bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
          <div className="flex items-center gap-4">
            <div className="grid h-16 w-16 place-items-center rounded-[22px] bg-gradient-to-br from-[#ffc83d] to-[#f53b2a] font-domine text-2xl font-bold text-white">{p.name[0]}</div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-domine text-2xl font-bold sm:text-3xl" data-testid="text-patient-name">{p.name}</h1>
                <Pill tone={statusTone(e.status)} testId="pill-encounter-status">{e.status}</Pill>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span className="font-mono text-[#c4271a]">{p.pulseId}</span>
                {vitals.map((v) => <span key={v}>{v}</span>)}
              </div>
              {e.reason && <div className="mt-1 text-sm">Visit for: <span className="font-medium">{e.reason}</span></div>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 lg:ml-auto">
            {!closed && <>
              <button className={btn.ghost} onClick={save} disabled={update.isPending} data-testid="button-save"><Save className="h-4 w-4" />{update.isPending ? "Saving" : "Save"}</button>
              <button className={btn.primary} onClick={() => setConfirmClose(true)} data-testid="button-close-visit"><CheckCircle2 className="h-4 w-4" /> Close visit</button>
            </>}
          </div>
        </div>
        {/* Allergies + conditions prominent */}
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          <div className={cn("rounded-2xl p-3.5", p.allergies.length ? "bg-[#fff0ea] ring-1 ring-[#f53b2a]/25" : "bg-[#f5f8f6]")} data-testid="block-allergies">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#c4271a]"><ShieldAlert className="h-3.5 w-3.5" /> Allergies</div>
            {p.allergies.length ? <div className="flex flex-wrap gap-1.5">{p.allergies.map((a) => <span key={a} className="rounded-full bg-[#f53b2a] px-2.5 py-0.5 text-sm font-medium text-white">{a}</span>)}</div>
              : <div className="text-sm text-[#17704a]">{p.hasAllergies === false ? "No known allergies" : "None recorded"}</div>}
          </div>
          <div className="rounded-2xl bg-[#fff8e6] p-3.5 ring-1 ring-[#ffc83d]/40" data-testid="block-conditions">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#8a5a00]"><HeartPulse className="h-3.5 w-3.5" /> Conditions</div>
            {p.conditions.length ? <div className="flex flex-wrap gap-1.5">{p.conditions.map((c) => <span key={c} className="rounded-full bg-[#ffc83d] px-2.5 py-0.5 text-sm font-medium text-[#3d2400]">{c}</span>)}</div>
              : <div className="text-sm text-muted-foreground">None recorded</div>}
          </div>
        </div>
      </motion.div>

      <div className="grid gap-5 xl:grid-cols-[1fr_400px]">
        <div className="space-y-5">
          {/* AI brief */}
          <Panel title="AI patient brief" icon={Sparkles} tone="sun" testId="panel-brief"
            action={<button onClick={doRefresh} disabled={refresh.isPending || generating} className="inline-flex items-center gap-1 text-xs font-medium text-[#8a5a00] hover:underline disabled:opacity-50" data-testid="button-refresh-brief">
              <RefreshCw className={cn("h-3.5 w-3.5", (refresh.isPending || generating) && "animate-spin")} /> Refresh</button>}>
            {generating && !brief ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-sm text-[#7a5200]"><Loader2 className="h-4 w-4 animate-spin" /> Reading {records.length} records and {previousVisits.length} past visits...</div>
                {[90, 75, 82, 60].map((w, i) => <div key={i} className="h-3 animate-pulse rounded bg-[#ffe9b0]" style={{ width: `${w}%` }} />)}
              </div>
            ) : !brief ? (
              <p className="text-sm text-muted-foreground">{e.summaryStatus === "failed" ? "The brief could not be generated. Try refresh." : "No brief yet."}</p>
            ) : (
              <div>
                <p className="font-domine text-lg leading-snug text-[#2a1813]" data-testid="text-brief-headline">{brief.headline}</p>
                <div className="mt-4 grid gap-5 md:grid-cols-2">
                  <div><div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8a5a00]">Key points</div><BriefList items={brief.keyPoints} icon={Sparkles} tone="text-[#f5a623]" /></div>
                  <div><div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#c4271a]">Risks</div><BriefList items={brief.risks} icon={AlertTriangle} tone="text-[#f53b2a]" /></div>
                  <div><div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8a5a00]">Current medications</div><BriefList items={brief.currentMedications} icon={PillIcon} tone="text-[#c27a00]" /></div>
                  <div><div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8a5a00]">Recent findings</div><BriefList items={brief.recentFindings} icon={FlaskConical} tone="text-[#2a7bbf]" /></div>
                </div>
                {brief.questionsToAsk.length > 0 && (
                  <div className="mt-5 rounded-2xl bg-white/80 p-4 ring-1 ring-[#ffe3a3]">
                    <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8a5a00]">Ask today</div>
                    <BriefList items={brief.questionsToAsk} icon={HelpCircle} tone="text-[#8a5a00]" />
                  </div>
                )}
                <div className="mt-3 flex items-center gap-2 font-mono text-[10px] text-[#8a6a40]">
                  {brief.model ?? "deterministic summary"} · {format(new Date(brief.generatedAt), "d MMM, h:mm a")}{generating && " · updating"}
                </div>
              </div>
            )}
          </Panel>

          {/* Visit notes or closing summary */}
          {closed ? (
            <Panel title="Visit closed" icon={Lock} tone="rose" testId="panel-closed">
              {e.closingSummary && <p className="mb-4 whitespace-pre-wrap text-sm leading-relaxed">{e.closingSummary}</p>}
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-xs text-muted-foreground">Diagnosis</dt><dd className="font-medium">{e.diagnosis || "—"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Follow-up</dt><dd className="font-medium">{e.followUp || "—"}</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Prescriptions</dt><dd className="mt-1 flex flex-wrap gap-1.5">{(e.prescriptions ?? []).map((r) => <Pill key={r} tone="sun">{r}</Pill>)}{!(e.prescriptions ?? []).length && "—"}</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Notes</dt><dd className="whitespace-pre-wrap">{e.notes || "—"}</dd></div>
              </dl>
              {e.closedAt && <div className="mt-4 text-xs text-muted-foreground">Closed {format(new Date(e.closedAt), "d MMM yyyy, h:mm a")} by {e.doctorName ?? "staff"}</div>}
            </Panel>
          ) : (
            <Panel title="This visit" icon={FileText} testId="panel-notes" action={savedAt && <span className="text-[11px] text-muted-foreground">Saved {format(savedAt, "h:mm a")}</span>}>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="md:col-span-2"><span className="mb-1 block text-xs font-medium text-[#5b3a30]">Clinical notes</span>
                  <textarea rows={4} value={notes} onChange={(x) => setNotes(x.target.value)} className={`${field} resize-y`} placeholder="Complaints, examination, vitals..." data-testid="input-notes" /></label>
                <label><span className="mb-1 block text-xs font-medium text-[#5b3a30]">Diagnosis</span>
                  <input value={diagnosis} onChange={(x) => setDiagnosis(x.target.value)} className={field} placeholder="T2DM, suboptimal control" data-testid="input-diagnosis" /></label>
                <label><span className="mb-1 block text-xs font-medium text-[#5b3a30]">Follow-up</span>
                  <input value={followUp} onChange={(x) => setFollowUp(x.target.value)} className={field} placeholder="Review in 6 weeks with HbA1c" data-testid="input-followup" /></label>
                <div className="md:col-span-2">
                  <span className="mb-1 block text-xs font-medium text-[#5b3a30]">Prescriptions</span>
                  <div className="flex gap-2">
                    <input value={rxDraft} onChange={(x) => setRxDraft(x.target.value)} onKeyDown={(x) => { if (x.key === "Enter") { x.preventDefault(); addRx(); } }} className={field} placeholder="Metformin 500mg — 1-0-1 after food" data-testid="input-rx" />
                    <button type="button" onClick={addRx} className={btn.sun} data-testid="button-add-rx"><Plus className="h-4 w-4" /></button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {rx.map((r, i) => (
                      <motion.span key={r + i} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="inline-flex items-center gap-1 rounded-full bg-[#fff4d6] py-1 pl-3 pr-1 text-sm text-[#5c3d00]">
                        {r}<button onClick={() => setRx(rx.filter((_, j) => j !== i))} className="rounded-full p-0.5 hover:bg-[#ffe08a]" aria-label="Remove"><X className="h-3 w-3" /></button>
                      </motion.span>
                    ))}
                  </div>
                </div>
              </div>
            </Panel>
          )}

          {/* Records */}
          <Panel title={`Records (${records.length})`} icon={FileText} testId="panel-records">
            {records.length === 0 ? <p className="text-sm text-muted-foreground">No records on this Pulse Line yet.</p> : (
              <div className="grid gap-3 md:grid-cols-2">
                {records.map((r) => (
                  <div key={r.id} className="rounded-2xl border border-[#f4e8e1] p-3.5" data-testid={`record-${r.id}`}>
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1"><div className="truncate font-medium">{r.title}</div><div className="text-xs text-muted-foreground">{r.recordType.replace("_", " ")}{r.issuer && ` · ${r.issuer}`}{r.recordDate && ` · ${format(new Date(r.recordDate), "d MMM yyyy")}`}</div></div>
                      {r.fileUrl && <a href={r.fileUrl} target="_blank" rel="noreferrer" className="text-xs text-[#f53b2a] hover:underline">Open</a>}
                    </div>
                    {r.aiSummary && <p className="mt-2 text-sm text-[#4b3530]">{r.aiSummary}</p>}
                    {!!r.findings?.length && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {r.findings.slice(0, 6).map((fd, i) => <Pill key={i} tone={fd.flag === "critical" || fd.flag === "high" ? "red" : fd.flag === "low" ? "sky" : "ink"}>{fd.label}: {fd.value}{fd.unit ? ` ${fd.unit}` : ""}</Pill>)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <div className="xl:sticky xl:top-20">
            <AskAi encounterId={id} suggestions={brief?.questionsToAsk?.length ? ["Summarise the last 6 months", "Any drug interactions with current meds?", ...brief.questionsToAsk] : ["Summarise the last 6 months", "Any drug interactions with current meds?", "What were the last lab findings?"]} />
          </div>
          <Panel title="Medications" icon={PillIcon} testId="panel-meds">
            {medications.length === 0 ? <p className="text-sm text-muted-foreground">No medications recorded.</p> : (
              <ul className="space-y-2">
                {medications.map((m) => (
                  <li key={m.id} className={cn("flex items-start gap-2 rounded-xl p-2", !m.active && "opacity-50")}>
                    <Droplet className="mt-0.5 h-4 w-4 text-[#f5a623]" />
                    <div className="min-w-0 flex-1"><div className="text-sm font-medium">{m.name} {m.dosage && <span className="text-muted-foreground">{m.dosage}</span>}</div>
                      <div className="text-xs text-muted-foreground">{[m.frequency, m.times.join(", "), m.prescribedBy].filter(Boolean).join(" · ")}</div></div>
                    {!m.active && <Pill>stopped</Pill>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Pulse Line" icon={HeartPulse} testId="panel-timeline">
            {timeline.length === 0 ? <p className="text-sm text-muted-foreground">No events yet.</p> : (
              <ol className="relative ml-2 space-y-3 border-l-2 border-[#ffd9cf] pl-4">
                {timeline.slice(0, 10).map((t) => (
                  <li key={t.id} className="relative">
                    <span className={cn("absolute -left-[23px] top-1 h-3 w-3 rounded-full ring-4 ring-white", t.severity === "critical" ? "bg-[#f53b2a]" : t.severity === "attention" ? "bg-[#ffc83d]" : "bg-[#f5b8ad]")} />
                    <div className="text-[11px] text-muted-foreground">{format(new Date(t.occurredAt), "d MMM yyyy")}{t.organizationName && ` · ${t.organizationName}`}</div>
                    <div className="text-sm font-medium">{t.title}</div>
                    {t.description && <div className="text-xs text-muted-foreground line-clamp-2">{t.description}</div>}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
          <Panel title="Previous visits" icon={History} testId="panel-previous">
            {previousVisits.length === 0 ? <p className="text-sm text-muted-foreground">First visit on PulseLine.</p> : (
              <ul className="space-y-2">
                {previousVisits.map((v) => (
                  <li key={v.id} className="rounded-xl bg-[#fbf5f1] p-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{v.organizationName}</span><span>{format(new Date(v.openedAt), "d MMM yyyy")}</span></div>
                    <div className="text-sm font-medium">{v.diagnosis ?? v.reason ?? "Visit"}</div>
                    {v.doctorName && <div className="text-xs text-muted-foreground">{v.doctorName}</div>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
        <AlertDialogContent className="rounded-[24px]">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-domine">Close this visit?</AlertDialogTitle>
            <AlertDialogDescription>Notes, diagnosis and {rx.length} prescription{rx.length === 1 ? "" : "s"} will be written to {p.name}'s Pulse Line. The visit becomes read-only.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">Keep open</AlertDialogCancel>
            <AlertDialogAction className="rounded-full bg-[#f53b2a] hover:bg-[#e0301f]" onClick={doClose} data-testid="button-confirm-close">Close visit</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
