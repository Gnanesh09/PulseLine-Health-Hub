"use client";

import { useEffect, useState } from "react";
import { motion, Reorder } from "framer-motion";
import { GripVertical, Eye, EyeOff, Save, Plus, Trash2, LayoutTemplate, icons, Circle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAdminListUiConfigs, useAdminUpdateUiConfig, getAdminListUiConfigsQueryKey, type UiConfig, type UiSection, type UiNavItem, type UiSurface } from "@workspace/api-client-react";
import { PageHeader, Panel, PageSkeleton, ErrorState, Pill, btn, field, errMsg } from "@/components/org/kit";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

function LIcon({ name, className }: { name: string; className?: string }) {
  const key = name.split(/[-_ ]/).map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join("") as keyof typeof icons;
  const C = icons[key] ?? Circle;
  return <C className={className} />;
}

const SECTION_LOOK: Record<string, string> = {
  sponsor_banner: "bg-gradient-to-r from-[#ffc83d] to-[#ff9a6b] h-16",
  schedule: "bg-white h-20",
  family: "bg-[#fff0ea] h-14",
  pulse_line: "bg-white h-24",
  records_glance: "bg-[#fff8e6] h-14",
  care_requests: "bg-[#fff5f2] h-12",
  quick_actions: "bg-white h-12",
  stats: "bg-white h-14",
};

export default function AdminUiPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const q = useAdminListUiConfigs();
  const save = useAdminUpdateUiConfig();
  const [surface, setSurface] = useState<UiSurface>("patient_home");
  const [drafts, setDrafts] = useState<Record<string, UiConfig>>({});
  const [jsonErr, setJsonErr] = useState<Record<string, string>>({});
  const [jsonText, setJsonText] = useState<Record<string, string>>({});

  useEffect(() => {
    if (q.data) {
      const d: Record<string, UiConfig> = {};
      q.data.forEach((c) => { d[c.surface] = { ...c, sections: [...c.sections].sort((a, b) => a.order - b.order) }; });
      setDrafts(d);
      const j: Record<string, string> = {};
      q.data.forEach((c) => c.sections.forEach((s) => { j[`${c.surface}:${s.id}`] = JSON.stringify(s.props ?? {}, null, 2); }));
      setJsonText(j);
    }
  }, [q.data]);

  if (q.isLoading) return <PageSkeleton />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;

  const cur = drafts[surface];
  const home = drafts["patient_home"];
  const navCfg = drafts["patient_nav"];
  const patch = (c: Partial<UiConfig>) => setDrafts((d) => ({ ...d, [surface]: { ...d[surface], ...c } }));
  const setSection = (id: string, p: Partial<UiSection>) => patch({ sections: cur.sections.map((s) => (s.id === id ? { ...s, ...p } : s)) });
  const setNav = (id: string, p: Partial<UiNavItem>) => patch({ navItems: cur.navItems.map((n) => (n.id === id ? { ...n, ...p } : n)) });

  const onJson = (s: UiSection, v: string) => {
    const k = `${surface}:${s.id}`;
    setJsonText((j) => ({ ...j, [k]: v }));
    try { setSection(s.id, { props: JSON.parse(v) }); setJsonErr((e) => ({ ...e, [k]: "" })); } catch { setJsonErr((e) => ({ ...e, [k]: "Invalid JSON" })); }
  };

  const doSave = () => {
    if (Object.entries(jsonErr).some(([k, v]) => k.startsWith(surface) && v)) { toast({ title: "Fix invalid JSON first", variant: "destructive" }); return; }
    save.mutate({ surface, data: { sections: cur.sections.map((s, i) => ({ ...s, order: i })), navItems: cur.navItems, flags: cur.flags } }, {
      onSuccess: () => { qc.invalidateQueries({ queryKey: getAdminListUiConfigsQueryKey() }); toast({ title: "Published", description: `${surface} is live for every user.` }); },
      onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }),
    });
  };

  return (
    <div>
      <PageHeader eyebrow="Server-driven UI" title="Interface editor" sub="Reorder, hide and configure what patients and organizations see — no app release required."
        actions={<button className={btn.primary} onClick={doSave} disabled={save.isPending || !cur} data-testid="button-publish"><Save className="h-4 w-4" />{save.isPending ? "Publishing" : "Publish"}</button>} />
      <div className="mb-5 inline-flex gap-1 rounded-full bg-[#fbf1eb] p-1">
        {q.data.map((c) => (
          <button key={c.surface} onClick={() => setSurface(c.surface)} data-testid={`surface-${c.surface}`} className={cn("relative rounded-full px-4 py-1.5 text-sm", surface === c.surface ? "font-medium text-[#c4271a]" : "text-muted-foreground")}>
            {surface === c.surface && <motion.span layoutId="surf-tab" className="absolute inset-0 rounded-full bg-white shadow-sm" />}<span className="relative">{c.surface.replace("_", " ")} <span className="text-[10px] text-muted-foreground">v{c.version}</span></span>
          </button>
        ))}
      </div>
      {!cur ? null : (
        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <div className="space-y-5">
            {cur.sections.length > 0 && (
              <Panel title="Sections — drag to reorder" icon={LayoutTemplate} testId="panel-sections">
                <Reorder.Group axis="y" values={cur.sections} onReorder={(v) => patch({ sections: v })} className="space-y-2">
                  {cur.sections.map((s) => {
                    const k = `${surface}:${s.id}`;
                    return (
                      <Reorder.Item key={s.id} value={s} className={cn("rounded-2xl border bg-white p-3", s.visible ? "border-[#f1e3da]" : "border-dashed border-[#efd9cd] opacity-60")} data-testid={`section-${s.id}`}>
                        <div className="flex items-center gap-2">
                          <GripVertical className="h-4 w-4 cursor-grab text-muted-foreground" />
                          <Pill tone="sun" className="font-mono">{s.type}</Pill>
                          <input value={s.title ?? ""} onChange={(e) => setSection(s.id, { title: e.target.value })} placeholder="Section title" className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-1 text-sm font-medium outline-none focus:bg-[#fbf5f1]" data-testid={`input-title-${s.id}`} />
                          <button onClick={() => setSection(s.id, { visible: !s.visible })} className="rounded-lg p-1.5 hover:bg-[#fff4ef]" data-testid={`toggle-visible-${s.id}`} aria-label="Toggle visibility">{s.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</button>
                        </div>
                        <details className="mt-2">
                          <summary className="cursor-pointer text-xs text-muted-foreground">props JSON</summary>
                          <textarea value={jsonText[k] ?? "{}"} onChange={(e) => onJson(s, e.target.value)} rows={6} className={cn(field, "mt-2 font-mono text-xs", jsonErr[k] && "border-[#f53b2a]")} data-testid={`json-${s.id}`} />
                          {jsonErr[k] && <div className="mt-1 text-xs text-[#c4271a]">{jsonErr[k]}</div>}
                        </details>
                      </Reorder.Item>
                    );
                  })}
                </Reorder.Group>
              </Panel>
            )}
            {(cur.navItems.length > 0 || surface === "patient_nav") && (
              <Panel title="Navigation items" icon={LayoutTemplate} testId="panel-nav"
                action={<button className="inline-flex items-center gap-1 text-xs font-medium text-[#f53b2a]" onClick={() => patch({ navItems: [...cur.navItems, { id: `nav_${Date.now()}`, label: "New tab", icon: "circle", route: "/app", visible: true }] })} data-testid="button-add-nav"><Plus className="h-3.5 w-3.5" /> Add</button>}>
                <Reorder.Group axis="y" values={cur.navItems} onReorder={(v) => patch({ navItems: v })} className="space-y-2">
                  {cur.navItems.map((n) => (
                    <Reorder.Item key={n.id} value={n} className="grid grid-cols-[auto_auto_1fr_1fr_1fr_auto_auto] items-center gap-2 rounded-2xl border border-[#f1e3da] bg-white p-2" data-testid={`nav-item-${n.id}`}>
                      <GripVertical className="h-4 w-4 cursor-grab text-muted-foreground" />
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#fff0ea] text-[#f53b2a]"><LIcon name={n.icon} className="h-4 w-4" /></span>
                      <input value={n.label} onChange={(e) => setNav(n.id, { label: e.target.value })} className={`${field} py-1.5`} placeholder="Label" />
                      <input value={n.icon} onChange={(e) => setNav(n.id, { icon: e.target.value })} className={`${field} py-1.5 font-mono text-xs`} placeholder="lucide icon" />
                      <input value={n.route} onChange={(e) => setNav(n.id, { route: e.target.value })} className={`${field} py-1.5 font-mono text-xs`} placeholder="/app/..." />
                      <button onClick={() => setNav(n.id, { visible: !n.visible })} className="rounded-lg p-1.5 hover:bg-[#fff4ef]" aria-label="Toggle">{n.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4 text-muted-foreground" />}</button>
                      <button onClick={() => patch({ navItems: cur.navItems.filter((x) => x.id !== n.id) })} className="rounded-lg p-1.5 hover:bg-[#fff0ea] hover:text-[#c4271a]" aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
                    </Reorder.Item>
                  ))}
                </Reorder.Group>
              </Panel>
            )}
          </div>

          {/* Live phone preview */}
          <div className="xl:sticky xl:top-20 xl:self-start">
            <div className="mb-2 text-center text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Live patient preview</div>
            <div className="mx-auto w-[300px] rounded-[44px] bg-[#2a1813] p-3 shadow-[0_30px_60px_-30px_rgba(42,24,19,0.6)]" data-testid="phone-preview">
              <div className="relative h-[600px] overflow-hidden rounded-[34px] bg-[#fdf9f6]">
                <div className="mx-auto mt-2 h-5 w-24 rounded-full bg-[#2a1813]" />
                <div className="h-[calc(100%-84px)] space-y-2 overflow-y-auto px-3 pt-3">
                  <div className="px-1 font-domine text-lg font-bold">Good morning, Asha</div>
                  {(home?.sections ?? []).filter((s) => s.visible).map((s) => (
                    <motion.div layout key={s.id} className={cn("rounded-2xl border border-[#f1e3da] p-2.5", SECTION_LOOK[s.type] ?? "bg-white h-14")}>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5b3a30]">{s.title || s.type.replace("_", " ")}</div>
                      {s.type === "sponsor_banner" && typeof s.props?.title === "string" && <div className="text-xs font-medium text-[#3d2400]">{s.props.title}</div>}
                    </motion.div>
                  ))}
                </div>
                <div className="absolute inset-x-0 bottom-0 flex h-16 items-center justify-around border-t border-[#f1e3da] bg-white px-2">
                  {(navCfg?.navItems ?? []).filter((n) => n.visible).slice(0, 5).map((n, i) => (
                    <div key={n.id} className={cn("flex flex-col items-center gap-0.5", i === 0 ? "text-[#f53b2a]" : "text-[#8a6a60]")}><LIcon name={n.icon} className="h-4 w-4" /><span className="text-[9px]">{n.label}</span></div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
