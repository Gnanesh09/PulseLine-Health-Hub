"use client";

import { PhoneCall } from "lucide-react";
import { getListPhoneCallsQueryKey, useListPhoneCalls } from "@workspace/api-client-react";
import { EmptyState, ErrorState, ListGroup, PageHeader, RowsSkeleton, SectionHeader } from "@/components/patient/kit";
import { CallRow, PhoneCallPanel } from "@/components/patient/phone-calls";

export default function CallsPage() {
  const calls = useListPhoneCalls({
    query: {
      queryKey: getListPhoneCallsQueryKey(),
      refetchInterval: (q) => ((q.state.data ?? []).some((c) => ["connecting", "ringing", "live"].includes(c.phase)) ? 3000 : 30000),
    },
  });
  const past = (calls.data ?? []).filter((c) => !["connecting", "ringing", "live", "scheduled"].includes(c.phase));
  return (
    <div className="space-y-5">
      <PageHeader title="Phone calls" back={{ href: "/app/ai", label: "Ask AI" }} meta="PulseLine Care calls your real phone. Transcripts and recordings are kept here." />
      <PhoneCallPanel />
      <section>
        <SectionHeader title="History" />
        {calls.isLoading ? (
          <RowsSkeleton rows={3} />
        ) : calls.isError ? (
          <ErrorState onRetry={() => calls.refetch()} />
        ) : past.length === 0 ? (
          <EmptyState icon={PhoneCall} title="No calls yet" body="When PulseLine Care calls you, the summary, transcript and recording show up here." />
        ) : (
          <ListGroup testId="list-calls">{past.map((c) => <CallRow key={c.id} call={c} />)}</ListGroup>
        )}
      </section>
    </div>
  );
}
