"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Plus, UserCog, Trash2, Users, Lock } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useListStaff, useCreateStaff, useUpdateStaff, useDeleteStaff, useGetSession, getListStaffQueryKey, type StaffMember } from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { PageHeader, Pill, Empty, Skel, ErrorState, btn, field, errMsg } from "@/components/org/kit";
import { useToast } from "@/hooks/use-toast";

const TITLES = ["doctor", "nurse", "technician", "pharmacist", "front_desk"];
const TITLE_TONE: Record<string, string> = { doctor: "red", nurse: "sky", technician: "plum", pharmacist: "mint", front_desk: "sun" };

type Form = { name: string; email: string; phone: string; password: string; role: "admin" | "staff"; title: string; specialty: string; active: boolean };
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

  return (
    <div>
      <PageHeader eyebrow="Team" title="Staff & credentials" sub="Everyone who can scan patients and open visits under your organization."
        actions={canManage ? <button className={btn.primary} onClick={openNew} data-testid="button-add-staff"><Plus className="h-4 w-4" /> Add staff</button> : <Pill tone="ink"><Lock className="h-3 w-3" /> View only</Pill>} />
      {q.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skel key={i} className="h-36" />)}</div>
      ) : q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : (q.data ?? []).length === 0 ? (
        <Empty icon={Users} title="Just you so far" sub="Add doctors, nurses and front desk so they can scan patients." action={canManage ? <button className={btn.primary} onClick={openNew}>Add staff</button> : undefined} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {(q.data ?? []).map((s, i) => (
            <motion.div key={s.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: s.active ? 1 : 0.6, y: 0 }} transition={{ delay: i * 0.03 }} className="rounded-[20px] border border-[#f1e3da] bg-white p-4" data-testid={`card-staff-${s.id}`}>
              <div className="flex items-start gap-3">
                <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-[#ffd76a] to-[#ff9a6b] font-semibold text-white">{s.name.split(" ").map((x) => x[0]).slice(0, 2).join("")}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{s.name}</div>
                  <div className="truncate text-xs text-muted-foreground">{s.email}</div>
                </div>
                {canManage && <Switch checked={s.active} onCheckedChange={(v) => toggleActive(s, v)} data-testid={`switch-active-${s.id}`} />}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {s.title && <Pill tone={TITLE_TONE[s.title] ?? "ink"}>{s.title.replace("_", " ")}</Pill>}
                {s.role === "admin" && <Pill tone="sun">admin</Pill>}
                {s.specialty && <Pill tone="ink">{s.specialty}</Pill>}
                {!s.active && <Pill tone="ink">inactive</Pill>}
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                <span>{s.encountersHandled ?? 0} visits handled</span>
                {canManage && (
                  <span className="flex gap-1">
                    <button onClick={() => openEdit(s)} className="rounded-lg p-1.5 hover:bg-[#fff4ef] hover:text-foreground" data-testid={`button-edit-${s.id}`} aria-label="Edit"><UserCog className="h-4 w-4" /></button>
                    <button onClick={() => setRemoving(s)} className="rounded-lg p-1.5 hover:bg-[#fff0ea] hover:text-[#c4271a]" data-testid={`button-remove-${s.id}`} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
                  </span>
                )}
              </div>
            </motion.div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-[24px] border-[#f1e3da] bg-[#fffdfb] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-domine text-xl">{editing ? `Edit ${editing.name}` : "Add a staff member"}</DialogTitle>
            <DialogDescription>{editing ? "Change role, title, status or reset their password." : "They'll sign in at /signin with these credentials."}</DialogDescription>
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
            <input placeholder="Specialty (e.g. Cardiology)" className={`${field} sm:col-span-2`} value={f.specialty} onChange={(e) => setF({ ...f, specialty: e.target.value })} data-testid="input-specialty" />
            <input required={!editing} minLength={6} type="password" placeholder={editing ? "New password (leave blank to keep)" : "Password (min 6)"} className={`${field} sm:col-span-2`} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="input-staff-password" />
            {editing && <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} /> Active</label>}
            {error && <div className="rounded-xl bg-[#fff0ea] px-3 py-2 text-sm text-[#c4271a] sm:col-span-2">{error}</div>}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>Cancel</button>
              <button className={btn.primary} disabled={create.isPending || update.isPending} data-testid="button-save-staff">{editing ? "Save changes" : "Create login"}</button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent className="rounded-[24px]">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-domine">Remove {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Their login stops working immediately. Past visits they handled stay on patients' Pulse Lines.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">Keep</AlertDialogCancel>
            <AlertDialogAction className="rounded-full bg-[#f53b2a] hover:bg-[#e0301f]" data-testid="button-confirm-remove"
              onClick={() => removing && del.mutate({ id: removing.id }, { onSuccess: () => { refresh(); toast({ title: "Staff removed" }); } })}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
