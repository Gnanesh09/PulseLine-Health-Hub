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
        className={cn("relative rounded-[22px] border p-5 text-left transition", active ? "border-[#f53b2a] bg-[#fff0ea] ring-4 ring-[#f53b2a]/10" : "border-[#efd9cd] bg-white hover:border-[#f5b8ad]", disabled && "cursor-not-allowed opacity-60")}>
        <div className="flex items-center gap-2"><Icon className={cn("h-5 w-5", active ? "text-[#f53b2a]" : "text-muted-foreground")} /><span className="font-domine text-lg font-semibold">{title}</span>{active && <Pill tone="red" className="ml-auto">active</Pill>}</div>
        <p className="mt-2 text-sm text-muted-foreground">{sub}</p>
      </button>
    );
  };

  return (
    <div className="max-w-5xl">
      <PageHeader eyebrow="Control" title="Application settings" sub={s.updatedAt ? `Last changed ${new Date(s.updatedAt).toLocaleString()}` : undefined} />
      <Panel title="Application mode" icon={ShieldCheck} testId="panel-mode">
        <div className="grid gap-3 md:grid-cols-2">
          <ModeCard m="test" title="Test" icon={FlaskConical} sub="No authentication anywhere. Visitors enter as demo personas — ideal for demos and QA." />
          <ModeCard m="production" title="Production" icon={ShieldCheck} sub="Full authentication. Every patient, staff member and admin signs in with credentials." />
        </div>
        {!s.adminPasswordConfigured && (
          <div className="mt-4 flex gap-2 rounded-2xl border border-[#ffe3a3] bg-[#fffaf0] p-3 text-sm text-[#7a5200]" data-testid="notice-admin-password">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Production can't be enabled yet. Set the <span className="font-mono font-semibold">PULSELINE_ADMIN_PASSWORD</span> secret so the admin account (admin@pulseline.com) can still sign in once auth is enforced.</span>
          </div>
        )}
      </Panel>

      <Panel className="mt-5" title="AI configuration" icon={Cpu} testId="panel-ai" action={<button className={btn.primary} onClick={saveAi} disabled={upd.isPending} data-testid="button-save-ai"><Save className="h-4 w-4" /> Save</button>}>
        <div className="mb-2 text-xs font-medium text-[#5b3a30]">Groq model pool — tried in order, rate-limited models fall through to the next</div>
        <ul className="space-y-1.5">
          {allModels.map((id) => {
            const inPool = pool.includes(id);
            const i = pool.indexOf(id);
            const status = models.data?.find((m) => m.id === id);
            return (
              <motion.li layout key={id} className={cn("flex items-center gap-3 rounded-2xl border px-3 py-2", inPool ? "border-[#f1e3da] bg-white" : "border-dashed border-[#efd9cd] bg-[#fbf8f6] opacity-70")} data-testid={`model-${id}`}>
                <Switch checked={inPool} onCheckedChange={() => toggle(id)} />
                <span className="w-6 text-center font-mono text-xs text-muted-foreground">{inPool ? i + 1 : "—"}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-sm">{id}</span>
                {status && <Pill tone={status.available ? "mint" : "sun"}>{status.tier}{!status.available && " · cooldown"}</Pill>}
                <button onClick={() => setPrimary(id)} title="Set primary" className={cn("rounded-lg p-1.5", primary === id ? "text-[#f5a623]" : "text-muted-foreground hover:text-[#f5a623]")} data-testid={`button-primary-${id}`}><Star className={cn("h-4 w-4", primary === id && "fill-current")} /></button>
                <button disabled={!inPool || i === 0} onClick={() => move(i, -1)} className="rounded-lg p-1.5 disabled:opacity-20 hover:bg-[#fff4ef]" aria-label="Up"><ArrowUp className="h-4 w-4" /></button>
                <button disabled={!inPool || i === pool.length - 1} onClick={() => move(i, 1)} className="rounded-lg p-1.5 disabled:opacity-20 hover:bg-[#fff4ef]" aria-label="Down"><ArrowDown className="h-4 w-4" /></button>
              </motion.li>
            );
          })}
        </ul>
        <div className="mt-2 text-xs text-muted-foreground">Primary model: <span className="font-mono text-foreground">{primary}</span></div>
        <div className="mt-6 grid gap-3 md:grid-cols-3">
          <label className="flex items-start gap-3 rounded-2xl bg-[#fbf5f1] p-4"><Switch checked={guard} onCheckedChange={setGuard} data-testid="switch-guardrails" /><span><span className="block text-sm font-medium">Triage guardrails</span><span className="text-xs text-muted-foreground">Deterministic red-flag rules override the LLM for emergencies.</span></span></label>
          <label className="flex items-start gap-3 rounded-2xl bg-[#fbf5f1] p-4"><Switch checked={auto} onCheckedChange={setAuto} data-testid="switch-autoapprove" /><span><span className="block text-sm font-medium">Auto-approve low risk</span><span className="text-xs text-muted-foreground">Agent actions marked low-risk execute without patient approval.</span></span></label>
          <label className="rounded-2xl bg-[#fbf5f1] p-4"><span className="block text-sm font-medium">Nudge resurface</span><span className="text-xs text-muted-foreground">Hours before an unanswered nudge reappears.</span>
            <input type="number" min={1} value={hours} onChange={(e) => setHours(Number(e.target.value))} className={`${field} mt-2`} data-testid="input-resurface" /></label>
        </div>
      </Panel>

      <AlertDialog open={!!pendingMode} onOpenChange={(o) => !o && setPendingMode(null)}>
        <AlertDialogContent className="rounded-[24px]">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-domine">Switch to {pendingMode} mode?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingMode === "production"
                ? "Authentication will be enforced everywhere. Demo personas stop working, all test sessions are signed out, and everyone must sign in with real credentials. Make sure you know the admin password."
                : "Authentication will be turned OFF. Anyone opening PulseLine enters as a demo persona, with no password. Never do this with real patient data."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
            <AlertDialogAction className="rounded-full bg-[#f53b2a] hover:bg-[#e0301f]" onClick={applyMode} data-testid="button-confirm-mode">Switch to {pendingMode}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
