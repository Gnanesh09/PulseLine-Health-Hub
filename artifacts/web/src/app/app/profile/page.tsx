"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Droplet, LogOut, Pencil, Phone, ShieldAlert, FlaskConical } from "lucide-react";
import {
  getGetMyProfileQueryKey,
  getGetPulseCardQueryKey,
  useGetMyProfile,
  useGetPulseCard,
  useGetSystemStatus,
  useLogout,
  useUpdateMyProfile,
  type PatientProfile,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { BottomSheet, ErrorState, Field, PillButton, Shimmer, errMsg, fieldCls } from "@/components/patient/kit";

function EditSheet({ p, open, onOpenChange }: { p: PatientProfile; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [f, setF] = useState({
    name: p.name, phone: p.phone || "", city: p.city || "", state: p.state || "", pincode: p.pincode || "",
    bloodGroup: p.bloodGroup || "", heightCm: p.heightCm?.toString() || "", weightKg: p.weightKg?.toString() || "",
    conditions: p.conditions.join(", "), allergies: p.allergies.join(", "),
    emergencyContactName: p.emergencyContactName || "", emergencyContactPhone: p.emergencyContactPhone || "",
  });
  const upd = useUpdateMyProfile({
    mutation: {
      onSuccess: () => { qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() }); qc.invalidateQueries({ queryKey: getGetPulseCardQueryKey() }); toast({ title: "Profile saved" }); onOpenChange(false); },
      onError: (e) => toast({ title: "Could not save", description: errMsg(e), variant: "destructive" }),
    },
  });
  const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const allergies = list(f.allergies);
    upd.mutate({ data: {
      name: f.name, phone: f.phone || undefined, city: f.city || undefined, state: f.state || undefined, pincode: f.pincode || undefined,
      bloodGroup: f.bloodGroup || undefined, heightCm: f.heightCm ? Number(f.heightCm) : undefined, weightKg: f.weightKg ? Number(f.weightKg) : undefined,
      conditions: list(f.conditions), allergies, hasAllergies: allergies.length > 0,
      emergencyContactName: f.emergencyContactName || undefined, emergencyContactPhone: f.emergencyContactPhone || undefined,
    } });
  };
  const inp = (k: keyof typeof f, label: string, extra?: { type?: string; placeholder?: string }) => (
    <Field label={label}><input type={extra?.type || "text"} placeholder={extra?.placeholder} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={fieldCls} data-testid={`input-profile-${k}`} /></Field>
  );
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Edit profile">
      <form onSubmit={submit} className="space-y-3">
        {inp("name", "Name")}
        {inp("phone", "Phone", { type: "tel" })}
        <div className="grid grid-cols-3 gap-2">{inp("city", "City")}{inp("state", "State")}{inp("pincode", "Pincode")}</div>
        <div className="grid grid-cols-3 gap-2">{inp("bloodGroup", "Blood")}{inp("heightCm", "Height cm", { type: "number" })}{inp("weightKg", "Weight kg", { type: "number" })}</div>
        {inp("conditions", "Conditions", { placeholder: "Diabetes, Hypertension" })}
        {inp("allergies", "Allergies", { placeholder: "Penicillin" })}
        <div className="grid grid-cols-2 gap-2">{inp("emergencyContactName", "Emergency contact")}{inp("emergencyContactPhone", "Their phone", { type: "tel" })}</div>
        <PillButton type="submit" className="w-full py-3.5" disabled={upd.isPending} testId="button-save-profile">{upd.isPending ? "Saving..." : "Save"}</PillButton>
      </form>
    </BottomSheet>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [edit, setEdit] = useState(false);
  const profile = useGetMyProfile();
  const card = useGetPulseCard();
  const status = useGetSystemStatus();
  const logout = useLogout({ mutation: { onSettled: () => { qc.clear(); router.push("/signin"); } } });

  if (profile.isLoading || card.isLoading) return <div className="space-y-3"><Shimmer className="h-[420px]" /><Shimmer className="h-32" /></div>;
  if (profile.isError || !profile.data) return <ErrorState onRetry={() => profile.refetch()} />;
  const p = profile.data;
  const c = card.data;

  return (
    <div className="pt-1 space-y-5">
      {status.data?.mode === "test" && (
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#fff1cc] px-3 py-1 text-[12px] font-medium text-[#7a5a00]" data-testid="badge-test-mode"><FlaskConical className="h-3.5 w-3.5" /> Test mode · v{status.data.version}</div>
      )}

      <motion.div initial={{ opacity: 0, rotateX: 12, y: 20 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }} className="relative overflow-hidden rounded-[32px] bg-[linear-gradient(160deg,#f53b2a_0%,#ff6a4a_55%,#ffb347_100%)] p-5 text-white shadow-[0_30px_60px_-28px_rgba(245,59,42,0.8)]" data-testid="card-pulse">
        <svg viewBox="0 0 400 60" className="absolute left-0 right-0 top-24 w-full opacity-20" fill="none"><path d="M0 30 H120 L132 8 L146 52 L160 2 L174 46 L186 30 H400" stroke="white" strokeWidth="3" /></svg>
        <div className="relative flex items-start justify-between">
          <div>
            <div className="font-museo text-[15px] font-bold">pulseline card</div>
            <div className="font-domine text-[24px] font-bold mt-2 leading-tight" data-testid="text-card-name">{c?.name || p.name}</div>
            <button onClick={() => { navigator.clipboard?.writeText(p.pulseId); toast({ title: "PulseLine ID copied" }); }} className="mt-1 inline-flex items-center gap-1.5 font-mono text-[13px] text-white/85" data-testid="button-copy-pulseid">{p.pulseId} <Copy className="h-3 w-3" /></button>
          </div>
          {(c?.bloodGroup || p.bloodGroup) && <div className="rounded-2xl bg-white/20 px-3 py-2 text-center backdrop-blur"><Droplet className="mx-auto h-4 w-4" /><div className="font-museo font-bold text-lg leading-none mt-1" data-testid="text-blood-group">{c?.bloodGroup || p.bloodGroup}</div></div>}
        </div>
        <div className="relative mt-5 flex justify-center">
          <div className="rounded-[26px] bg-[#fffbf5] p-4" data-testid="qr-pulse">
            {c ? <QRCodeSVG value={c.qrPayload} size={196} fgColor="#231f24" bgColor="#fffbf5" level="M" /> : <div className="h-[196px] w-[196px] grid place-items-center text-[#231f24] text-sm">Card unavailable</div>}
          </div>
        </div>
        <div className="relative mt-3 text-center text-[12.5px] text-white/85">Show this at the hospital. The doctor scans it to see your whole line.</div>
      </motion.div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-3xl bg-[#fff4f1] p-4">
          <div className="flex items-center gap-1 text-[11px] uppercase tracking-[0.16em] text-[#c4281a]"><ShieldAlert className="h-3.5 w-3.5" /> Allergies</div>
          <div className="mt-1.5 text-[14px]" data-testid="text-allergies">{(c?.allergies ?? p.allergies).join(", ") || "None known"}</div>
        </div>
        <div className="rounded-3xl bg-[#fffaea] p-4">
          <div className="text-[11px] uppercase tracking-[0.16em] text-[#7a5a00]">Conditions</div>
          <div className="mt-1.5 text-[14px]" data-testid="text-conditions">{(c?.conditions ?? p.conditions).join(", ") || "None listed"}</div>
        </div>
        <div className="col-span-2 flex items-center gap-3 rounded-3xl bg-white border border-[#f1e4dc] p-4">
          <div className="grid h-10 w-10 place-items-center rounded-full bg-[#231f24] text-white"><Phone className="h-4 w-4" /></div>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Emergency contact</div>
            <div className="text-[14px] font-medium truncate" data-testid="text-emergency">{p.emergencyContactName ? `${p.emergencyContactName} · ${p.emergencyContactPhone || ""}` : "Not set"}</div>
          </div>
          {p.emergencyContactPhone && <a href={`tel:${p.emergencyContactPhone}`} className="rounded-full bg-[#f53b2a] px-3 py-1.5 text-[12.5px] text-white" data-testid="link-call-emergency">Call</a>}
        </div>
      </div>

      <div className="rounded-3xl bg-white border border-[#f1e4dc] divide-y divide-[#f4ebe5]">
        {[
          ["Email", p.email], ["Phone", p.phone], ["Age", p.age ? `${p.age} years` : null], ["Gender", p.gender],
          ["Height / Weight", p.heightCm || p.weightKg ? `${p.heightCm ?? "–"} cm · ${p.weightKg ?? "–"} kg` : null],
          ["Location", [p.city, p.state, p.pincode].filter(Boolean).join(", ") || null], ["Language", p.language],
        ].map(([k, v]) => (
          <div key={k as string} className="flex items-center justify-between px-4 py-3 text-[14px]"><span className="text-muted-foreground">{k}</span><span className="text-right truncate max-w-[60%]">{v || "—"}</span></div>
        ))}
      </div>

      <div className="flex gap-2">
        <PillButton variant="ink" className="flex-1 py-3" onClick={() => setEdit(true)} testId="button-edit-profile"><Pencil className="h-4 w-4" /> Edit profile</PillButton>
        <PillButton variant="soft" className="py-3" onClick={() => logout.mutate()} disabled={logout.isPending} testId="button-logout"><LogOut className="h-4 w-4" /> Sign out</PillButton>
      </div>
      {edit && <EditSheet p={p} open={edit} onOpenChange={setEdit} />}
    </div>
  );
}
