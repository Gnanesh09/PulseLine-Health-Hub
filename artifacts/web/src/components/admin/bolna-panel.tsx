"use client";

import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Loader2, PhoneCall, RefreshCw } from "lucide-react";
import { getGetAdminBolnaQueryKey, useGetAdminBolna, useSyncAdminBolna } from "@workspace/api-client-react";
import { Panel, Pill, btn, errMsg } from "@/components/org/kit";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/** Admin: health of each Bolna account used for real phone calls, plus recent calls. */
export function BolnaPanel() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const q = useGetAdminBolna({ query: { queryKey: getGetAdminBolnaQueryKey(), refetchInterval: 15000 } });
  const sync = useSyncAdminBolna({
    mutation: {
      onSuccess: (d) => {
        qc.setQueryData(getGetAdminBolnaQueryKey(), d);
        toast({ title: "Agents synced", description: `${d.accounts.filter((a) => a.agentId).length} of ${d.accounts.filter((a) => a.configured).length} accounts ready` });
      },
      onError: (e) => toast({ title: "Sync failed", description: errMsg(e), variant: "destructive" }),
    },
  });
  const d = q.data;

  return (
    <Panel
      className="mt-4"
      title="Phone calls (Bolna)"
      icon={PhoneCall}
      testId="panel-bolna"
      action={
        d?.enabled ? (
          <button className={btn.ghost} onClick={() => sync.mutate()} disabled={sync.isPending} data-testid="button-bolna-sync">
            {sync.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Re-sync agents
          </button>
        ) : undefined
      }
    >
      {q.isLoading ? (
        <div className="h-24 animate-pulse rounded-xl bg-subtle" />
      ) : !d ? (
        <div className="text-[13px] text-ink-3">Could not load Bolna status.</div>
      ) : !d.enabled ? (
        <div className="rounded-xl bg-warn-soft p-3 text-[13px] text-warn" data-testid="notice-bolna-off">
          Calling not set up. Add <span className="font-mono font-semibold">BOLNA_API_KEY_1</span> (and optionally <span className="font-mono">_2</span>, <span className="font-mono">_3</span>) to place real AI phone calls.
        </div>
      ) : (
        <>
          <div className="grid gap-2 md:grid-cols-3">
            {d.accounts.map((a) => (
              <div key={a.slot} className={cn("rounded-xl border p-3", a.configured ? "border-line bg-surface" : "border-dashed border-line-strong bg-subtle/60")} data-testid={`bolna-account-${a.slot}`}>
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-semibold text-ink">Account {a.slot}</span>
                  <span className="ml-auto">
                    {!a.configured ? <Pill tone="ink">no key</Pill> : a.coolingDown ? <Pill tone="sun">cooling down</Pill> : a.agentId ? <Pill tone="mint">ready</Pill> : <Pill tone="sun">no agent</Pill>}
                  </span>
                </div>
                {a.configured && (
                  <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[12.5px]">
                    <dt className="text-ink-3">Wallet</dt><dd className="text-right text-ink">{a.wallet != null ? `$${(a.wallet / 100).toFixed(2)}` : "—"}</dd>
                    <dt className="text-ink-3">Parallel calls</dt><dd className="text-right text-ink">{a.concurrencyMax ?? "—"}</dd>
                    <dt className="text-ink-3">Calls (24 h)</dt><dd className="text-right text-ink">{a.callsToday}</dd>
                    <dt className="text-ink-3">Agent</dt><dd className="truncate text-right font-mono text-ink" title={a.agentId ?? ""}>{a.agentId ? a.agentId.slice(0, 8) : "—"}</dd>
                  </dl>
                )}
                {a.lastError && <div className="mt-2 line-clamp-2 break-words text-[12px] text-[#a6321f]" title={a.lastError}>{a.lastError}</div>}
              </div>
            ))}
          </div>
          <div className="mt-3 text-[12.5px] text-ink-3" data-testid="text-bolna-tools">
            {d.toolsEnabled
              ? <>Live tools and status webhook on <span className="font-mono text-ink">{d.publicUrl}</span>.</>
              : <>Live tools are off: set <span className="font-mono text-ink">PULSELINE_PUBLIC_URL</span> to a public https address so the agent can check schedules, find hospitals and raise SOS during a call. Calls still work with the patient context and results are polled.</>}
          </div>
          {d.recentCalls.length > 0 && (
            <div className="mt-4">
              <div className="mb-1.5 text-[13px] font-medium text-ink-2">Recent calls</div>
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                {d.recentCalls.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-[13px]" data-testid={`bolna-call-${c.id}`}>
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{c.patientName}</span>
                    <span className="text-ink-3">{format(parseISO(c.createdAt), "d MMM, h:mm a")}</span>
                    <span className="text-ink-3">{c.account ? `acct ${c.account}` : "—"}</span>
                    <Pill tone={c.phase === "ended" ? "mint" : c.phase === "failed" || c.phase === "missed" ? "red" : "sky"}>{c.status}</Pill>
                    {c.error && <span className="basis-full truncate text-[12px] text-ink-3" title={c.error}>{c.error}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
