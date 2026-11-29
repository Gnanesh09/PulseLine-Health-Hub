"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { format } from "date-fns";
import { Building2, Check, X, MapPin, Mail, Phone, Hash } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAdminListOrganizations, useDecideOrganization, getAdminListOrganizationsQueryKey, getGetAdminOverviewQueryKey, type OrganizationStatus, type Organization } from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { PageHeader, Pill, Empty, ErrorState, FilterChips, TableSkeleton, btn, field, statusTone, errMsg } from "@/components/org/kit";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export default function AdminOrgsPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [tab, setTab] = useState<OrganizationStatus>("pending");
  const params = { status: tab };
  const q = useAdminListOrganizations(params, { query: { queryKey: getAdminListOrganizationsQueryKey(params) } });
  const decide = useDecideOrganization();
  const [target, setTarget] = useState<{ org: Organization; decision: "approve" | "reject" } | null>(null);
  const [note, setNote] = useState("");

  const submit = () => {
    if (!target) return;
    decide.mutate({ id: target.org.id, data: { decision: target.decision, note: note || undefined } }, {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ["/api/admin/organizations"] });
        qc.invalidateQueries({ queryKey: getAdminListOrganizationsQueryKey({ status: "pending" }) });
        qc.invalidateQueries({ queryKey: getGetAdminOverviewQueryKey() });
        toast({ title: target.decision === "approve" ? `${target.org.name} is live on PulseLine` : `${target.org.name} rejected` });
        setTarget(null); setNote("");
      },
      onError: (e) => toast({ title: "Decision failed", description: errMsg(e), variant: "destructive" }),
    });
  };

  return (
    <div>
      <PageHeader title="Organizations" />
      <div className="mb-4">
        <FilterChips<OrganizationStatus> value={tab} onChange={setTab} options={[{ value: "pending", label: "Pending" }, { value: "approved", label: "Approved" }, { value: "rejected", label: "Rejected" }]} />
      </div>
      {q.isLoading ? <TableSkeleton rows={4} />
        : q.isError ? <ErrorState onRetry={() => q.refetch()} />
        : (q.data ?? []).length === 0 ? <Empty icon={Building2} title={tab === "pending" ? "Queue empty" : `No ${tab} organizations`} />
        : (
          <div className="grid gap-3 lg:grid-cols-2">
            <AnimatePresence>
              {(q.data ?? []).map((o) => (
                <motion.div layout key={o.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40 }} className="flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-4 shadow-card" data-testid={`card-org-${o.id}`}>
                  <div className="flex items-start gap-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink"><Building2 className="h-5 w-5" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-[15px] font-semibold text-ink">{o.name}</div>
                      <div className="truncate text-[12px] text-ink-3">{o.adminName} · {format(new Date(o.createdAt), "d MMM yyyy")}</div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1"><Pill tone="sky">{o.type}</Pill><Pill tone={statusTone(o.status)}>{o.status}</Pill></div>
                  </div>
                  <dl className="mt-3 grid gap-1.5 text-[13px] text-ink-2 sm:grid-cols-2">
                    <span className="flex min-w-0 items-center gap-1.5"><Mail className="h-3.5 w-3.5 shrink-0 text-ink-3" /><span className="truncate">{o.email}</span></span>
                    <span className="flex min-w-0 items-center gap-1.5"><Phone className="h-3.5 w-3.5 shrink-0 text-ink-3" /><span className="truncate">{o.phone}</span></span>
                    <span className="flex min-w-0 items-center gap-1.5"><MapPin className="h-3.5 w-3.5 shrink-0 text-ink-3" /><span className="truncate">{[o.address, o.city, o.state].filter(Boolean).join(", ")}</span></span>
                    <span className="flex min-w-0 items-center gap-1.5"><Hash className="h-3.5 w-3.5 shrink-0 text-ink-3" /><span className="truncate">{o.registrationNumber ?? "—"}</span></span>
                  </dl>
                  {o.reviewNote && <p className="mt-3 rounded-xl bg-subtle p-2.5 text-[13px] text-ink-2">{o.reviewNote}</p>}
                  {o.status === "approved" && <div className="mt-3 text-[12px] text-ink-3">{o.staffCount ?? 0} staff</div>}
                  {o.status !== "approved" && (
                    <div className="mt-auto flex gap-2 pt-4">
                      <button className={cn(btn.primary, "flex-1 sm:flex-none")} onClick={() => setTarget({ org: o, decision: "approve" })} data-testid={`button-approve-${o.id}`}><Check className="h-4 w-4" /> Approve</button>
                      {o.status === "pending" && <button className={cn(btn.ghost, "flex-1 sm:flex-none")} onClick={() => setTarget({ org: o, decision: "reject" })} data-testid={`button-reject-${o.id}`}><X className="h-4 w-4" /> Reject</button>}
                    </div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      <Dialog open={!!target} onOpenChange={(v) => !v && setTarget(null)}>
        <DialogContent className="pl-app rounded-2xl bg-surface">
          <DialogHeader>
            <DialogTitle className="text-[18px] font-semibold">{target?.decision === "approve" ? "Approve" : "Reject"} {target?.org.name}?</DialogTitle>
            <DialogDescription>{target?.decision === "approve" ? `Admin: ${target?.org.email}` : "They see your note on sign in."}</DialogDescription>
          </DialogHeader>
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className={`${field} h-auto resize-none py-2.5`} data-testid="input-note" />
          <div className="flex justify-end gap-2">
            <button className={btn.ghost} onClick={() => setTarget(null)}>Cancel</button>
            <button className={btn.primary} onClick={submit} disabled={decide.isPending} data-testid="button-confirm-decision">{decide.isPending ? "Saving" : target?.decision === "approve" ? "Approve" : "Reject"}</button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
