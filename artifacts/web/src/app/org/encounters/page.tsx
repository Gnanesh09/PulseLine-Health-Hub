"use client";

import { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ScanLine, ChevronRight, Stethoscope } from "lucide-react";
import { useListEncounters, getListEncountersQueryKey, type EncounterStatus } from "@workspace/api-client-react";
import { PageHeader, Pill, Empty, ErrorState, FilterChips, ResponsiveTable, TableSkeleton, btn, statusTone } from "@/components/org/kit";

export default function EncountersPage() {
  const [status, setStatus] = useState<EncounterStatus | "all">("open");
  const params = status === "all" ? {} : { status };
  const q = useListEncounters(params, { query: { queryKey: getListEncountersQueryKey(params) } });

  const rows = q.data ?? [];
  return (
    <div>
      <PageHeader title="Visits" sub={q.data ? `${rows.length} ${status === "all" ? "total" : status}` : undefined}
        actions={<Link href="/org/scan" className={btn.primary}><ScanLine className="h-4 w-4" /> New visit</Link>} />
      <div className="mb-4">
        <FilterChips<EncounterStatus | "all"> value={status} onChange={setStatus} options={[{ value: "open", label: "Open" }, { value: "closed", label: "Closed" }, { value: "all", label: "All" }]} />
      </div>
      {q.isLoading ? (
        <TableSkeleton />
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : rows.length === 0 ? (
        <Empty icon={Stethoscope} title={status === "open" ? "No open visits" : "No visits"} action={<Link href="/org/scan" className={btn.primary}>Scan patient</Link>} />
      ) : (
        <ResponsiveTable
          rows={rows}
          rowKey={(e) => e.id}
          rowHref={(e) => `/org/encounters/${e.id}`}
          rowTestId={(e) => `row-encounter-${e.id}`}
          cardTitle={(e) => (
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-medium text-ink">{e.patientName}</div>
                <div className="truncate text-[13px] text-ink-3">{e.diagnosis || e.reason || "General visit"}</div>
              </div>
              <Pill tone={statusTone(e.status)}>{e.status}</Pill>
            </div>
          )}
          columns={[
            { key: "patient", header: "Patient", hideOnCard: true, cell: (e) => (
              <div className="min-w-0">
                <div className="truncate font-medium text-ink">{e.patientName}</div>
                <div className="font-mono text-[12px] text-ink-3">{e.patientPulseId}</div>
              </div>
            ) },
            { key: "reason", header: "Reason", hideOnCard: true, className: "max-w-[280px]", cell: (e) => <span className="line-clamp-1 text-ink-2">{e.diagnosis || e.reason || "General visit"}</span> },
            { key: "doctor", header: "Doctor", cell: (e) => <span className="text-ink-2">{e.doctorName ?? "—"}</span> },
            { key: "opened", header: "Opened", className: "whitespace-nowrap", cell: (e) => <span className="tabular-nums text-ink-2">{format(new Date(e.openedAt), "d MMM, h:mm a")}</span> },
            { key: "status", header: "Status", hideOnCard: true, cell: (e) => <Pill tone={statusTone(e.status)}>{e.status}</Pill> },
            { key: "go", header: <span className="sr-only">Open</span>, hideOnCard: true, className: "w-8", cell: () => <ChevronRight className="h-4 w-4 text-ink-3" /> },
          ]}
        />
      )}
    </div>
  );
}
