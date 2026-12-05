"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ShieldCheck, FlaskConical, ArrowUp, ArrowDown, Star, Cpu, AlertTriangle, Save } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useGetAdminSettings, useUpdateAdminSettings, useListAiModels, getGetAdminSettingsQueryKey, getGetSystemStatusQueryKey, getGetSessionQueryKey, type AppMode } from "@workspace/api-client-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { PageHeader, Panel, PageSkeleton, ErrorState, Pill, btn, field, errMsg } from "@/components/org/kit";
import { useToast } from "@/hooks/use-toast";
import { BolnaPanel } from "@/components/admin/bolna-panel";
import { cn } from "@/lib/utils";

export default function AdminSettingsPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const q = useGetAdminSettings();
  const models = useListAiModels();
  const upd = useUpdateAdminSettings();
  const [pendingMode, setPendingMode] = useState<AppMode | null>(null);
  const [pool, setPool] = useState<string[]>([]);
  const [primary, setPrimary] = useState("");
  const [guard, setGuard] = useState(true);
  const [auto, setAuto] = useState(false);
  const [hours, setHours] = useState(24);

  useEffect(() => {
    if (q.data) { setPool(q.data.modelPool); setPrimary(q.data.primaryModel); setGuard(q.data.triageGuardrails); setAuto(q.data.autoApproveLowRiskActions); setHours(q.data.nudgeResurfaceHours); }
  }, [q.data]);

  if (q.isLoading) return <PageSkeleton />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;
  const s = q.data;
  const allModels = Array.from(new Set([...pool, ...(models.data ?? []).map((m) => m.id)]));

  const onSaved = (title: string) => () => {
    qc.invalidateQueries({ queryKey: getGetAdminSettingsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetSystemStatusQueryKey() });
    qc.invalidateQueries({ queryKey: getGetSessionQueryKey() });
    toast({ title });
  };
  const applyMode = () => pendingMode && upd.mutate({ data: { mode: pendingMode } }, { onSuccess: onSaved(`Switched to ${pendingMode} mode`), onError: (e) => toast({ title: "Mode not changed", description: errMsg(e), variant: "destructive" }), onSettled: () => setPendingMode(null) });
  const saveAi = () => upd.mutate({ data: { modelPool: pool, primaryModel: primary, triageGuardrails: guard, autoApproveLowRiskActions: auto, nudgeResurfaceHours: Number(hours) } }, { onSuccess: onSaved("AI settings saved"), onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }) });

  const move = (i: number, d: number) => { const n = [...pool]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; setPool(n); };
  const toggle = (id: string) => setPool(pool.includes(id) ? pool.filter((x) => x !== id) : [...pool, id]);

  const ModeCard = ({ m, title, sub, icon: Icon }: { m: AppMode; title: string; sub: string; icon: typeof ShieldCheck }) => {
    const active = s.mode === m;
    const disabled = m === "production" && !s.adminPasswordConfigured;
    return (
      <button disabled={active || disabled} onClick={() => setPendingMode(m)} data-testid={`mode-${m}`}
        aria-pressed={active} className={cn("relative min-h-[72px] rounded-xl border p-4 text-left transition", active ? "border-[#f53b2a] bg-brand-soft" : "border-line-strong bg-surface hover:border-ink-3", disabled && "cursor-not-allowed opacity-60")}>
        <div className="flex items-center gap-2"><Icon className={cn("h-5 w-5", active ? "text-[#e0321f]" : "text-ink-3")} /><span className="text-[15px] font-semibold text-ink">{title}</span>{active && <Pill tone="red" className="ml-auto">active</Pill>}</div>
        <p className="mt-1 text-[13px] text-ink-3">{sub}</p>
      </button>
    );
  };

  return (
    <div className="max-w-5xl">
      <PageHeader title="Settings" sub={s.updatedAt ? `Updated ${new Date(s.updatedAt).toLocaleString()}` : undefined} />
      <Panel title="Mode" icon={ShieldCheck} testId="panel-mode">
        <div className="grid gap-3 md:grid-cols-2">
          <ModeCard m="test" title="Test" icon={FlaskConical} sub="No sign-in. Demo personas." />
          <ModeCard m="production" title="Production" icon={ShieldCheck} sub="Everyone signs in." />
        </div>
        {!s.adminPasswordConfigured && (
          <div className="mt-3 flex gap-2 rounded-xl bg-warn-soft p-3 text-[13px] text-warn" data-testid="notice-admin-password">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 break-words">Set <span className="font-mono font-semibold">PULSELINE_ADMIN_PASSWORD</span> to enable production.</span>
          </div>
        )}
      </Panel>

      <Panel className="mt-4" title="AI" icon={Cpu} testId="panel-ai" action={<button className={btn.primary} onClick={saveAi} disabled={upd.isPending} data-testid="button-save-ai"><Save className="h-4 w-4" /> Save</button>}>
        <div className="mb-2 text-[13px] font-medium text-ink-2">Model pool, in fallback order</div>
        <ul className="space-y-1.5">
          {allModels.map((id) => {
            const inPool = pool.includes(id);
            const i = pool.indexOf(id);
            const status = models.data?.find((m) => m.id === id);
            return (
              <motion.li layout key={id} className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border py-1 pl-3 pr-1", inPool ? "border-line bg-surface" : "border-dashed border-line-strong bg-subtle/60")} data-testid={`model-${id}`}>
                <Switch checked={inPool} onCheckedChange={() => toggle(id)} aria-label={`Use ${id}`} />
                <span className="w-5 text-center font-mono text-[12px] text-ink-3">{inPool ? i + 1 : "—"}</span>
                <span className={cn("min-w-0 flex-1 basis-[140px] truncate font-mono text-[13px]", inPool ? "text-ink" : "text-ink-3")}>{id}</span>
                <span className="ml-auto flex items-center">
                {status && <Pill tone={status.available ? "mint" : "sun"} className="mr-1">{status.tier}{!status.available && " · cooldown"}</Pill>}
                <button onClick={() => setPrimary(id)} title="Set primary" aria-label={`Set ${id} as primary`} aria-pressed={primary === id} className={cn(btn.icon, primary === id ? "text-[#d98a00]" : "hover:text-[#d98a00]")} data-testid={`button-primary-${id}`}><Star className={cn("h-4 w-4", primary === id && "fill-current")} /></button>
                <button disabled={!inPool || i === 0} onClick={() => move(i, -1)} className={cn(btn.icon, "disabled:opacity-20")} aria-label="Move up"><ArrowUp className="h-4 w-4" /></button>
                <button disabled={!inPool || i === pool.length - 1} onClick={() => move(i, 1)} className={cn(btn.icon, "disabled:opacity-20")} aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
                </span>
              </motion.li>
            );
          })}
        </ul>
        <div className="mt-2 break-all text-[12px] text-ink-3">Primary: <span className="font-mono text-ink">{primary}</span></div>
        <div className="mt-4 grid gap-2 md:grid-cols-3">
          <label className="flex min-h-14 items-center gap-3 rounded-xl bg-subtle px-4 py-3"><span className="min-w-0 flex-1 text-[14px] font-medium text-ink">Triage guardrails</span><Switch checked={guard} onCheckedChange={setGuard} data-testid="switch-guardrails" /></label>
          <label className="flex min-h-14 items-center gap-3 rounded-xl bg-subtle px-4 py-3"><span className="min-w-0 flex-1 text-[14px] font-medium text-ink">Auto-approve low-risk actions</span><Switch checked={auto} onCheckedChange={setAuto} data-testid="switch-autoapprove" /></label>
          <label className="flex min-h-14 items-center gap-3 rounded-xl bg-subtle px-4 py-2"><span className="min-w-0 flex-1 text-[14px] font-medium text-ink">Nudge resurface (h)</span>
            <input type="number" min={1} value={hours} onChange={(e) => setHours(Number(e.target.value))} className={`${field} w-20 text-center`} data-testid="input-resurface" /></label>
        </div>
      </Panel>

      <BolnaPanel />

      <AlertDialog open={!!pendingMode} onOpenChange={(o) => !o && setPendingMode(null)}>
        <AlertDialogContent className="pl-app rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Switch to {pendingMode} mode?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingMode === "production"
                ? "Everyone must sign in. Demo sessions end."
                : "Sign-in turns off. Anyone can enter as a demo persona. Never use with real patient data."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 rounded-full">Cancel</AlertDialogCancel>
            <AlertDialogAction className="h-11 rounded-full bg-[#f53b2a] hover:bg-[#e0301f]" onClick={applyMode} data-testid="button-confirm-mode">Switch to {pendingMode}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
