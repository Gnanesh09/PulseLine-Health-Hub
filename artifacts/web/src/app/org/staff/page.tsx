"use client";

import { useState } from "react";
import { Plus, UserCog, Trash2, Users, Lock } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useListStaff, useCreateStaff, useUpdateStaff, useDeleteStaff, useGetSession, getListStaffQueryKey, type StaffMember } from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { PageHeader, Pill, Empty, ErrorState, ResponsiveTable, TableSkeleton, btn, field, errMsg } from "@/components/org/kit";
import { useToast } from "@/hooks/use-toast";

const TITLES = ["doctor", "nurse", "technician", "pharmacist", "front_desk"];
const TITLE_TONE: Record<string, string> = { doctor: "red", nurse: "sky", technician: "plum", pharmacist: "mint", front_desk: "sun" };

type Form = { name: string; email: string; phone: string; password: string; role: "admin" | "staff"; title: string; specialty: string; active: boolean };
function Avatar({ name, active }: { name: string; active: boolean }) {
  return <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[13px] font-semibold ${active ? "bg-brand-soft text-brand-ink" : "bg-subtle text-ink-3"}`}>{name.split(" ").map((x) => x[0]).slice(0, 2).join("")}</div>;
}

const blank: Form = { name: "", email: "", phone: "", password: "", role: "staff", title: "doctor", specialty: "", active: true };

export default function StaffPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const session = useGetSession();
  const canManage = session.data?.user?.role === "org_admin";
  const q = useListStaff();
  const create = useCreateStaff();
  const update = useUpdateStaff();
  const del = useDeleteStaff();
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Form>(blank);
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: getListStaffQueryKey() });
  const openNew = () => { setEditing(null); setF(blank); setError(null); setOpen(true); };
  const openEdit = (s: StaffMember) => {
    setEditing(s);
    setF({ name: s.name, email: s.email, phone: s.phone ?? "", password: "", role: s.role, title: s.title ?? "doctor", specialty: s.specialty ?? "", active: s.active });
    setError(null);
    setOpen(true);
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const done = { onSuccess: () => { refresh(); setOpen(false); toast({ title: editing ? "Staff updated" : "Staff member added" }); }, onError: (err: unknown) => setError(errMsg(err)) };
    if (editing) {
      update.mutate({ id: editing.id, data: { role: f.role, title: f.title, specialty: f.specialty || undefined, active: f.active, password: f.password || undefined } }, done);
    } else {
      create.mutate({ data: { name: f.name, email: f.email, phone: f.phone || undefined, password: f.password, role: f.role, title: f.title, specialty: f.specialty || undefined } }, done);
    }
  };

  const toggleActive = (s: StaffMember, active: boolean) => update.mutate({ id: s.id, data: { active } }, { onSuccess: refresh });

  const Actions = ({ s }: { s: StaffMember }) => (
    <span className="flex shrink-0 justify-end">
      <button onClick={(e) => { e.stopPropagation(); openEdit(s); }} className={btn.icon} data-testid={`button-edit-${s.id}`} aria-label={`Edit ${s.name}`}><UserCog className="h-4 w-4" /></button>
      <button onClick={(e) => { e.stopPropagation(); setRemoving(s); }} className={`${btn.icon} hover:text-brand-ink`} data-testid={`button-remove-${s.id}`} aria-label={`Remove ${s.name}`}><Trash2 className="h-4 w-4" /></button>
    </span>
  );

  return (
    <div>
      <PageHeader title="Staff" sub={q.data ? `${q.data.length} members` : undefined}
        actions={canManage ? <button className={btn.primary} onClick={openNew} data-testid="button-add-staff"><Plus className="h-4 w-4" /> Add staff</button> : <Pill tone="ink"><Lock className="h-3 w-3" /> View only</Pill>} />
      {q.isLoading ? (
        <TableSkeleton rows={6} />
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : (q.data ?? []).length === 0 ? (
        <Empty icon={Users} title="No staff yet" action={canManage ? <button className={btn.primary} onClick={openNew}>Add staff</button> : undefined} />
      ) : (
        <ResponsiveTable
          rows={q.data ?? []}
          rowKey={(s) => s.id}
          rowTestId={(s) => `card-staff-${s.id}`}
          cardTitle={(s) => (
            <div className="flex items-center gap-3">
              <Avatar name={s.name} active={s.active} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-medium text-ink">{s.name}</div>
                <div className="truncate text-[13px] text-ink-3">{s.email}</div>
              </div>
              {canManage && <Actions s={s} />}
            </div>
          )}
          columns={[
            { key: "name", header: "Name", hideOnCard: true, cell: (s) => (
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={s.name} active={s.active} />
                <div className="min-w-0"><div className="truncate font-medium text-ink">{s.name}</div><div className="truncate text-[12px] text-ink-3">{s.email}</div></div>
              </div>
            ) },
            { key: "role", header: "Role", cell: (s) => (
              <div className="flex flex-wrap gap-1">
                {s.title && <Pill tone={TITLE_TONE[s.title] ?? "ink"}>{s.title.replace("_", " ")}</Pill>}
                {s.role === "admin" && s.title !== "admin" && <Pill tone="sun">admin</Pill>}
              </div>
            ) },
            { key: "spec", header: "Specialty", cell: (s) => <span className="text-ink-2">{s.specialty || "—"}</span> },
            { key: "visits", header: "Visits", className: "tabular-nums", cell: (s) => <span className="text-ink-2">{s.encountersHandled ?? 0}</span> },
            { key: "active", header: "Active", cell: (s) => canManage
              ? <Switch checked={s.active} onCheckedChange={(v) => toggleActive(s, v)} aria-label={`${s.name} active`} data-testid={`switch-active-${s.id}`} />
              : <Pill tone={s.active ? "mint" : "ink"}>{s.active ? "active" : "inactive"}</Pill> },
            ...(canManage ? [{ key: "actions", header: <span className="sr-only">Actions</span>, hideOnCard: true, className: "w-28 text-right", cell: (s: StaffMember) => <Actions s={s} /> }] : []),
          ]}
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="pl-app max-h-[90dvh] overflow-y-auto rounded-2xl border-line bg-surface sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-[18px] font-semibold">{editing ? editing.name : "Add staff"}</DialogTitle>
            <DialogDescription className="sr-only">{editing ? "Edit staff member" : "Create a staff login"}</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
            {!editing && <>
              <input required placeholder="Full name" className={`${field} sm:col-span-2`} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="input-staff-name" />
              <input required type="email" placeholder="Email" className={field} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="input-staff-email" />
              <input placeholder="Phone" className={field} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} data-testid="input-staff-phone" />
            </>}
            <select className={field} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} data-testid="select-title">
              {TITLES.map((t) => <option key={t} value={t}>{t.replace("_", " ")}</option>)}
            </select>
            <select className={field} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Form["role"] })} data-testid="select-role">
              <option value="staff">Staff</option><option value="admin">Org admin</option>
            </select>
            <input placeholder="Specialty" className={`${field} sm:col-span-2`} value={f.specialty} onChange={(e) => setF({ ...f, specialty: e.target.value })} data-testid="input-specialty" />
            <input required={!editing} minLength={6} type="password" placeholder={editing ? "New password (optional)" : "Password (min 6)"} className={`${field} sm:col-span-2`} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="input-staff-password" />
            {editing && <label className="flex min-h-11 items-center gap-2 text-[14px] sm:col-span-2"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} /> Active</label>}
            {error && <div className="rounded-xl bg-brand-soft px-3 py-2 text-[14px] text-brand-ink sm:col-span-2">{error}</div>}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>Cancel</button>
              <button className={btn.primary} disabled={create.isPending || update.isPending} data-testid="button-save-staff">{editing ? "Save changes" : "Create login"}</button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent className="pl-app rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-domine">Remove {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Their login stops working. Past visits stay.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 rounded-full">Keep</AlertDialogCancel>
            <AlertDialogAction className="h-11 rounded-full bg-[#f53b2a] hover:bg-[#e0301f]" data-testid="button-confirm-remove"
              onClick={() => removing && del.mutate({ id: removing.id }, { onSuccess: () => { refresh(); toast({ title: "Staff removed" }); } })}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
