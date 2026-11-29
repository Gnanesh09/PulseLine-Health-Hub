"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { format } from "date-fns";
import { Building2, Check, X, MapPin, Mail, Phone, Hash } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAdminListOrganizations, useDecideOrganization, getAdminListOrganizationsQueryKey, getGetAdminOverviewQueryKey, type OrganizationStatus, type Organization } from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { PageHeader, Pill, Empty, Skel, ErrorState, btn, field, statusTone, errMsg } from "@/components/org/kit";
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
      <PageHeader eyebrow="Network" title="Organization approvals" sub="Every hospital, clinic, lab and pharmacy is verified by a human before it can see a single patient." />
      <div className="mb-5 inline-flex gap-1 rounded-full bg-[#fbf1eb] p-1">
        {(["pending", "approved", "rejected"] as const).map((s) => (
          <button key={s} onClick={() => setTab(s)} data-testid={`tab-${s}`} className={cn("relative rounded-full px-4 py-1.5 text-sm capitalize", tab === s ? "font-medium text-[#c4271a]" : "text-muted-foreground")}>
            {tab === s && <motion.span layoutId="org-tab" className="absolute inset-0 rounded-full bg-white shadow-sm" />}<span className="relative">{s}</span>
          </button>
        ))}
      </div>
      {q.isLoading ? <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2].map((i) => <Skel key={i} className="h-48" />)}</div>
        : q.isError ? <ErrorState onRetry={() => q.refetch()} />
        : (q.data ?? []).length === 0 ? <Empty icon={Building2} title={tab === "pending" ? "Approval queue is empty" : `No ${tab} organizations`} sub={tab === "pending" ? "New registrations from /org/signup land here." : undefined} />
        : (
          <div className="grid gap-4 md:grid-cols-2">
            <AnimatePresence>
              {(q.data ?? []).map((o, i) => (
                <motion.div layout key={o.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40 }} transition={{ delay: i * 0.03 }} className="rounded-[22px] border border-[#f1e3da] bg-white p-5" data-testid={`card-org-${o.id}`}>
                  <div className="flex items-start gap-3">
                    <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[#fff0ea] text-[#c4271a]"><Building2 className="h-5 w-5" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="font-domine text-lg font-semibold">{o.name}</div>
                      <div className="text-xs text-muted-foreground">{o.adminName} · registered {format(new Date(o.createdAt), "d MMM yyyy")}</div>
                    </div>
                    <div className="flex flex-col items-end gap-1"><Pill tone="sky">{o.type}</Pill><Pill tone={statusTone(o.status)}>{o.status}</Pill></div>
                  </div>
                  <div className="mt-4 grid gap-1.5 text-sm text-[#4b3530] sm:grid-cols-2">
                    <span className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 text-muted-foreground" />{o.email}</span>
                    <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 text-muted-foreground" />{o.phone}</span>
                    <span className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-muted-foreground" />{[o.address, o.city, o.state].filter(Boolean).join(", ")}</span>
                    <span className="flex items-center gap-1.5"><Hash className="h-3.5 w-3.5 text-muted-foreground" />{o.registrationNumber ?? "No reg. number"}</span>
                  </div>
                  {o.reviewNote && <p className="mt-3 rounded-xl bg-[#fbf5f1] p-2.5 text-xs">Note: {o.reviewNote}</p>}
                  {o.status === "approved" && <div className="mt-3 text-xs text-muted-foreground">{o.staffCount ?? 0} staff</div>}
                  {o.status !== "approved" && (
                    <div className="mt-4 flex gap-2">
                      <button className={btn.primary} onClick={() => setTarget({ org: o, decision: "approve" })} data-testid={`button-approve-${o.id}`}><Check className="h-4 w-4" /> Approve</button>
                      {o.status === "pending" && <button className={btn.ghost} onClick={() => setTarget({ org: o, decision: "reject" })} data-testid={`button-reject-${o.id}`}><X className="h-4 w-4" /> Reject</button>}
                    </div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      <Dialog open={!!target} onOpenChange={(v) => !v && setTarget(null)}>
        <DialogContent className="rounded-[24px] bg-[#fffdfb]">
          <DialogHeader>
            <DialogTitle className="font-domine">{target?.decision === "approve" ? "Approve" : "Reject"} {target?.org.name}?</DialogTitle>
            <DialogDescription>{target?.decision === "approve" ? `${target?.org.email} becomes the organization admin and can sign in immediately.` : "They'll see your note when they sign in."}</DialogDescription>
          </DialogHeader>
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note (e.g. verified with state medical council)" className={field} data-testid="input-note" />
          <div className="flex justify-end gap-2">
            <button className={btn.ghost} onClick={() => setTarget(null)}>Cancel</button>
            <button className={btn.primary} onClick={submit} disabled={decide.isPending} data-testid="button-confirm-decision">{decide.isPending ? "Saving" : target?.decision === "approve" ? "Approve" : "Reject"}</button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
