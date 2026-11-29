"use client";

import { useEffect, useState } from "react";
import { motion, Reorder } from "framer-motion";
import { GripVertical, Pin, Eye, EyeOff, Save, Plus, Trash2, LayoutTemplate, icons, Circle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAdminListUiConfigs, useAdminUpdateUiConfig, getAdminListUiConfigsQueryKey, type UiConfig, type UiSection, type UiNavItem, type UiSurface } from "@workspace/api-client-react";
import { PageHeader, Panel, PageSkeleton, ErrorState, Pill, btn, field, errMsg } from "@/components/org/kit";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { PINNED_HOME_SECTIONS, isPinnedHomeSection } from "@/lib/home-layout";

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
  const pinnedMode = surface === "patient_home";
  const pinned = pinnedMode ? PINNED_HOME_SECTIONS.map((t) => cur?.sections.find((s) => s.type === t)).filter((s): s is UiSection => !!s) : [];
  const movable = cur ? (pinnedMode ? cur.sections.filter((s) => !isPinnedHomeSection(s.type)) : cur.sections) : [];
  const homeOrdered = home ? [
    ...PINNED_HOME_SECTIONS.map((t) => home.sections.find((s) => s.type === t)).filter((s): s is UiSection => !!s),
    ...home.sections.filter((s) => !isPinnedHomeSection(s.type)),
  ] : [];
  const patch = (c: Partial<UiConfig>) => setDrafts((d) => ({ ...d, [surface]: { ...d[surface], ...c } }));
  const setSection = (id: string, p: Partial<UiSection>) => patch({ sections: cur.sections.map((s) => (s.id === id ? { ...s, ...p } : s)) });
  const setNav = (id: string, p: Partial<UiNavItem>) => patch({ navItems: cur.navItems.map((n) => (n.id === id ? { ...n, ...p } : n)) });

  const onJson = (s: UiSection, v: string) => {
    const k = `${surface}:${s.id}`;
    setJsonText((j) => ({ ...j, [k]: v }));
    try { setSection(s.id, { props: JSON.parse(v) }); setJsonErr((e) => ({ ...e, [k]: "" })); } catch { setJsonErr((e) => ({ ...e, [k]: "Invalid JSON" })); }
  };

  const renderSection = (s: UiSection, draggable: boolean) => {
    const k = `${surface}:${s.id}`;
    const cls = cn("rounded-xl border bg-surface p-2", s.visible ? "border-line" : "border-dashed border-line-strong opacity-60");
    const body = (
      <>
        <div className="flex items-center gap-2">
          {draggable ? <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-ink-3" aria-label="Drag to reorder" /> : <Pin className="h-4 w-4 shrink-0 text-ink-3" aria-label="Pinned" />}
          <Pill tone="sun" className="hidden font-mono sm:inline-flex">{s.type}</Pill>
          <input value={s.title ?? ""} onChange={(e) => setSection(s.id, { title: e.target.value })} placeholder="Section title" aria-label="Section title" className="h-11 min-w-0 flex-1 rounded-lg bg-transparent px-2 text-[14px] font-medium outline-none focus:bg-subtle" data-testid={`input-title-${s.id}`} />
          <button onClick={() => setSection(s.id, { visible: !s.visible })} className={btn.icon} data-testid={`toggle-visible-${s.id}`} aria-label={s.visible ? "Hide section" : "Show section"} aria-pressed={s.visible}>{s.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</button>
        </div>
        <details className="px-1">
          <summary className="flex h-9 cursor-pointer items-center rounded-lg text-[12px] text-ink-3">Props</summary>
          <textarea value={jsonText[k] ?? "{}"} onChange={(e) => onJson(s, e.target.value)} rows={6} className={cn(field, "mb-1 h-auto py-2 font-mono text-[12px]", jsonErr[k] && "border-[#f53b2a]")} data-testid={`json-${s.id}`} />
          {jsonErr[k] && <div className="mt-1 text-xs text-[#c4271a]">{jsonErr[k]}</div>}
        </details>
      </>
    );
    return draggable
      ? <Reorder.Item key={s.id} value={s} className={cls} data-testid={`section-${s.id}`}>{body}</Reorder.Item>
      : <div key={s.id} className={cls} data-testid={`section-${s.id}`}>{body}</div>;
  };

  const doSave = () => {
    if (Object.entries(jsonErr).some(([k, v]) => k.startsWith(surface) && v)) { toast({ title: "Fix invalid JSON first", variant: "destructive" }); return; }
    save.mutate({ surface, data: { sections: cur.sections.map((s, i) => ({ ...s, order: i })), navItems: cur.navItems, flags: cur.flags } }, {
      onSuccess: () => { qc.invalidateQueries({ queryKey: getAdminListUiConfigsQueryKey() }); toast({ title: "Published" }); },
      onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }),
    });
  };

  return (
    <div>
      <PageHeader title="UI editor"
        actions={<button className={btn.primary} onClick={doSave} disabled={save.isPending || !cur} data-testid="button-publish"><Save className="h-4 w-4" />{save.isPending ? "Publishing" : "Publish"}</button>} />
      <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
        {q.data.map((c) => (
          <button key={c.surface} onClick={() => setSurface(c.surface)} aria-pressed={surface === c.surface} data-testid={`surface-${c.surface}`} className={cn("tap inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] capitalize", surface === c.surface ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink-2")}>
            {c.surface.replace("_", " ")} <span className={surface === c.surface ? "text-white/70" : "text-ink-3"}>v{c.version}</span>
          </button>
        ))}
      </div>
      {!cur ? null : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-4">
            {cur.sections.length > 0 && (
              <Panel title="Home sections" icon={LayoutTemplate} testId="panel-sections">
                {pinned.length > 0 && (
                  <div className="mb-3 space-y-2" data-testid="pinned-sections">
                    <div className="px-1 text-[12px] font-medium text-ink-3">Pinned to top</div>
                    {pinned.map((s) => renderSection(s, false))}
                  </div>
                )}
                {pinnedMode && movable.length > 0 && <div className="mb-2 px-1 text-[12px] font-medium text-ink-3">Below, in this order</div>}
                <Reorder.Group axis="y" values={movable} onReorder={(v) => patch({ sections: [...pinned, ...v] })} className="space-y-2">
                  {movable.map((s) => renderSection(s, true))}
                </Reorder.Group>
              </Panel>
            )}
            {(cur.navItems.length > 0 || surface === "patient_nav") && (
              <Panel title="Navigation" icon={LayoutTemplate} testId="panel-nav"
                action={<button className="tap inline-flex items-center gap-1 rounded-lg text-[13px] font-medium text-brand-ink" onClick={() => patch({ navItems: [...cur.navItems, { id: `nav_${Date.now()}`, label: "New tab", icon: "circle", route: "/app", visible: true }] })} data-testid="button-add-nav"><Plus className="h-3.5 w-3.5" /> Add</button>}>
                <Reorder.Group axis="y" values={cur.navItems} onReorder={(v) => patch({ navItems: v })} className="space-y-2">
                  {cur.navItems.map((n) => (
                    <Reorder.Item key={n.id} value={n} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-2 md:flex-nowrap" data-testid={`nav-item-${n.id}`}>
                      <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-ink-3" aria-label="Drag to reorder" />
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-[#e0321f]"><LIcon name={n.icon} className="h-4 w-4" /></span>
                      <input aria-label="Label" value={n.label} onChange={(e) => setNav(n.id, { label: e.target.value })} className={`${field} min-w-0 flex-1 basis-[120px]`} placeholder="Label" />
                      <span className="ml-auto flex shrink-0 md:order-last">
                      <button onClick={() => setNav(n.id, { visible: !n.visible })} className={btn.icon} aria-label={n.visible ? "Hide" : "Show"} aria-pressed={n.visible}>{n.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4 text-ink-3" />}</button>
                      <button onClick={() => patch({ navItems: cur.navItems.filter((x) => x.id !== n.id) })} className={`${btn.icon} hover:text-brand-ink`} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
                      </span>
                      <input aria-label="Icon" value={n.icon} onChange={(e) => setNav(n.id, { icon: e.target.value })} className={`${field} min-w-0 flex-1 basis-[110px] font-mono text-[12px]`} placeholder="icon" />
                      <input aria-label="Route" value={n.route} onChange={(e) => setNav(n.id, { route: e.target.value })} className={`${field} min-w-0 flex-1 basis-[110px] font-mono text-[12px]`} placeholder="/app/..." />
                    </Reorder.Item>
                  ))}
                </Reorder.Group>
              </Panel>
            )}
          </div>

          {/* Live phone preview */}
          <div className="hidden md:block xl:sticky xl:top-20 xl:self-start">
            <div className="mb-2 text-center text-[12px] font-medium text-ink-3">Preview</div>
            <div className="mx-auto w-[280px] rounded-[40px] bg-ink p-2.5 shadow-float" data-testid="phone-preview">
              <div className="relative h-[560px] overflow-hidden rounded-[32px] bg-canvas">
                <div className="mx-auto mt-2 h-5 w-24 rounded-full bg-ink" />
                <div className="h-[calc(100%-84px)] space-y-2 overflow-y-auto px-3 pt-3">
                  <div className="px-1 font-domine text-lg font-bold text-ink">Good morning</div>
                  {homeOrdered.filter((s) => s.visible).map((s) => (
                    <motion.div layout key={s.id} className={cn("rounded-2xl border border-line p-2.5", SECTION_LOOK[s.type] ?? "bg-white h-14")}>
                      <div className="text-[11px] font-semibold text-ink-2">{s.title || s.type.replace("_", " ")}</div>
                      {s.type === "sponsor_banner" && typeof s.props?.title === "string" && <div className="text-xs font-medium text-[#3d2400]">{s.props.title}</div>}
                    </motion.div>
                  ))}
                </div>
                <div className="absolute inset-x-0 bottom-0 flex h-16 items-center justify-around border-t border-line bg-surface px-2">
                  {(navCfg?.navItems ?? []).filter((n) => n.visible).slice(0, 5).map((n, i) => (
                    <div key={n.id} className={cn("flex flex-col items-center gap-0.5", i === 0 ? "text-[#e0321f]" : "text-ink-3")}><LIcon name={n.icon} className="h-4 w-4" /><span className="text-[9px]">{n.label}</span></div>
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
