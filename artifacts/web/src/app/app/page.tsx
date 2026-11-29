"use client";

import { motion } from "framer-motion";
import { useGetPatientHome, useGetUiConfig, type UiSection } from "@workspace/api-client-react";
import { ErrorState, PageSkeleton, fadeUp } from "@/components/patient/kit";
import { SECTION_RENDERERS } from "@/components/patient/home-sections";
import { SosHomeCard } from "@/components/patient/sos";

const DEFAULT_SECTIONS: UiSection[] = ["sponsor_banner", "quick_actions", "schedule", "family", "pulse_line", "stats", "records_glance", "care_requests"].map((t, i) => ({ id: t, type: t, visible: true, order: i }));

export default function PatientHomePage() {
  const home = useGetPatientHome();
  const cfg = useGetUiConfig("patient_home");

  if (home.isLoading || cfg.isLoading) return <PageSkeleton />;
  if (home.isError || !home.data) return <ErrorState onRetry={() => home.refetch()} />;

  const sections = (cfg.data?.sections?.length ? cfg.data.sections : DEFAULT_SECTIONS)
    .filter((s) => s.visible && SECTION_RENDERERS[s.type])
    .sort((a, b) => a.order - b.order);
  const h = home.data;
  const first = h.profile.name.split(" ")[0];

  return (
    <div className="space-y-7 pt-2">
      <motion.div variants={fadeUp} initial="hidden" animate="show" className="px-1">
        <div className="text-[13px] text-muted-foreground" data-testid="text-greeting">{h.greeting}</div>
        <h1 className="font-domine text-[28px] font-bold leading-tight">
          {first}, <span className="text-[#f53b2a]">we&apos;ve got you.</span>
        </h1>
      </motion.div>
      <motion.div variants={fadeUp} initial="hidden" animate="show" custom={0.5}>
        <SosHomeCard />
      </motion.div>
      {sections.map((s, i) => {
        const R = SECTION_RENDERERS[s.type];
        return (
          <motion.div key={s.id} variants={fadeUp} initial="hidden" animate="show" custom={i + 1}>
            <R home={h} section={s} />
          </motion.div>
        );
      })}
    </div>
  );
}
