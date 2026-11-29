"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { ScanLine, ChevronRight, Stethoscope } from "lucide-react";
import { useListEncounters, getListEncountersQueryKey, type EncounterStatus } from "@workspace/api-client-react";
import { PageHeader, Pill, Empty, Skel, ErrorState, btn, statusTone } from "@/components/org/kit";
import { cn } from "@/lib/utils";

export default function EncountersPage() {
  const [status, setStatus] = useState<EncounterStatus | "all">("open");
  const params = status === "all" ? {} : { status };
  const q = useListEncounters(params, { query: { queryKey: getListEncountersQueryKey(params) } });

  return (
    <div>
      <PageHeader eyebrow="Visits" title="Patient visits" sub="Every scan opens a visit. Closing one writes it onto the patient's Pulse Line."
        actions={<Link href="/org/scan" className={btn.primary}><ScanLine className="h-4 w-4" /> New visit</Link>} />
      <div className="mb-5 inline-flex gap-1 rounded-full bg-[#fbf1eb] p-1">
        {(["open", "closed", "all"] as const).map((s) => (
          <button key={s} onClick={() => setStatus(s)} data-testid={`filter-${s}`} className={cn("relative rounded-full px-4 py-1.5 text-sm capitalize", status === s ? "text-[#c4271a] font-medium" : "text-muted-foreground")}>
            {status === s && <motion.span layoutId="enc-filter" className="absolute inset-0 rounded-full bg-white shadow-sm" />}
            <span className="relative">{s}</span>
          </button>
        ))}
      </div>
      {q.isLoading ? (
        <div className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Skel key={i} className="h-16" />)}</div>
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : (q.data ?? []).length === 0 ? (
        <Empty icon={Stethoscope} title={status === "open" ? "No open visits" : "No visits here"} sub="Scan a patient's PulseLine QR to begin." action={<Link href="/org/scan" className={btn.primary}>Scan patient</Link>} />
      ) : (
        <div className="overflow-hidden rounded-[20px] border border-[#f1e3da] bg-white">
          {(q.data ?? []).map((e, i) => (
            <motion.div key={e.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
              <Link href={`/org/encounters/${e.id}`} data-testid={`row-encounter-${e.id}`} className="flex items-center gap-4 border-b border-[#f6ece6] px-5 py-4 last:border-0 hover:bg-[#fffaf7]">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#fff0ea] font-domine text-lg font-bold text-[#c4271a]">{e.patientName[0]}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><span className="truncate font-medium">{e.patientName}</span><span className="font-mono text-[11px] text-muted-foreground">{e.patientPulseId}</span></div>
                  <div className="truncate text-sm text-muted-foreground">{e.diagnosis ?? e.reason ?? "General visit"}</div>
                </div>
                <div className="hidden text-right text-xs text-muted-foreground sm:block">
                  <div>{e.doctorName ?? "—"}</div>
                  <div>{format(new Date(e.openedAt), "d MMM, h:mm a")}</div>
                </div>
                <Pill tone={statusTone(e.status)}>{e.status}</Pill>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
