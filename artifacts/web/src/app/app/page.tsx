"use client";

import { motion } from "framer-motion";
import { format } from "date-fns";
import { useGetPatientHome, useGetUiConfig, type UiSection } from "@workspace/api-client-react";
import { ErrorState, PageSkeleton, fadeUp } from "@/components/patient/kit";
import { SosHomeCard } from "@/components/patient/sos";
import { AskPrompt, PRIMARY_RENDERERS, SECONDARY_RENDERERS } from "@/components/patient/home-sections";
import { NudgeDock } from "@/components/patient/NudgeCard";
import { isPinnedHomeSection } from "@/lib/home-layout";

const DEFAULT_SECTIONS: UiSection[] = ["sponsor_banner", "quick_actions", "schedule", "family", "pulse_line", "stats", "records_glance", "care_requests"].map((t, i) => ({ id: t, type: t, visible: true, order: i }));

export default function PatientHomePage() {
  const home = useGetPatientHome();
  const cfg = useGetUiConfig("patient_home");

  if (home.isLoading || cfg.isLoading) return <PageSkeleton />;
  if (home.isError || !home.data) return <ErrorState onRetry={() => home.refetch()} />;
  const h = home.data;
  const first = h.profile.name.split(" ")[0];
  const all = cfg.data?.sections?.length ? cfg.data.sections : DEFAULT_SECTIONS;
  const byType = new Map(all.map((s) => [s.type, s]));
  const primary = (type: string) => {
    const s = byType.get(type);
    if (!s || !s.visible) return null;
    const R = PRIMARY_RENDERERS[type];
    return <R home={h} section={s} />;
  };
  const secondary = all
    .filter((s) => s.visible && !isPinnedHomeSection(s.type) && SECONDARY_RENDERERS[s.type])
    .sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-4">
      <motion.div variants={fadeUp} initial="hidden" animate="show" className="px-1">
        <div className="text-[13px] text-ink-3">{format(new Date(), "EEEE, d MMM")}</div>
        <h1 className="font-domine text-[24px] font-bold leading-tight text-ink lg:text-[28px]" data-testid="text-greeting">{h.greeting || `Hi ${first}`}</h1>
      </motion.div>

      <motion.div variants={fadeUp} initial="hidden" animate="show" custom={0.5}>
        <SosHomeCard />
      </motion.div>

      <motion.div variants={fadeUp} initial="hidden" animate="show" custom={1} className="space-y-4">
        {primary("schedule")}
        <NudgeDock />
        <AskPrompt />
        {primary("quick_actions")}
        {primary("pulse_line")}
      </motion.div>

      {secondary.length > 0 && (
        <div className="grid gap-4 pt-2 lg:grid-cols-2">
          {secondary.map((s, i) => {
            const R = SECONDARY_RENDERERS[s.type];
            return (
              <motion.div key={s.id} variants={fadeUp} initial="hidden" animate="show" custom={i + 2} className="min-w-0 empty:hidden">
                <R home={h} section={s} />
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
