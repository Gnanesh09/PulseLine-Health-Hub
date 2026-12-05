"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Droplet, LogOut, Pencil, Phone, FlaskConical } from "lucide-react";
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
import { LocationPicker, fromProfile, homeLocationPayload, type PickedLocation } from "@/components/location/location-picker";
import { PhoneCallPanel } from "@/components/patient/phone-calls";
import { BottomSheet, ErrorState, Field, ListGroup, PageHeader, PillButton, RowsSkeleton, SectionHeader, Shimmer, errMsg, fieldCls } from "@/components/patient/kit";

function EditSheet({ p, open, onOpenChange }: { p: PatientProfile; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [f, setF] = useState({
    name: p.name, phone: p.phone || "",
    bloodGroup: p.bloodGroup || "", heightCm: p.heightCm?.toString() || "", weightKg: p.weightKg?.toString() || "",
    conditions: p.conditions.join(", "), allergies: p.allergies.join(", "),
    emergencyContactName: p.emergencyContactName || "", emergencyContactPhone: p.emergencyContactPhone || "",
  });
  const [home, setHome] = useState<PickedLocation>(() => fromProfile(p));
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
      name: f.name, phone: f.phone || undefined,
      city: home.city.trim() || undefined, state: home.state.trim() || undefined, pincode: home.pincode || undefined,
      homeLocation: homeLocationPayload(home),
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
        <div className="pt-1">
          <div className="mb-2 text-[14px] font-semibold text-ink">Home location</div>
          <LocationPicker value={home} onChange={setHome} inputClassName={fieldCls} />
        </div>
        <Field label="Blood group">
          <select value={f.bloodGroup} onChange={(e) => setF({ ...f, bloodGroup: e.target.value })} className={fieldCls} data-testid="input-profile-bloodGroup">
            <option value="">Not set</option>
            {["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"].map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">{inp("heightCm", "Height (cm)", { type: "number" })}{inp("weightKg", "Weight (kg)", { type: "number" })}</div>
        {inp("conditions", "Conditions", { placeholder: "Diabetes, Hypertension" })}
        {inp("allergies", "Allergies", { placeholder: "Penicillin" })}
        {inp("emergencyContactName", "Emergency contact")}
        {inp("emergencyContactPhone", "Emergency phone", { type: "tel" })}
        <PillButton type="submit" size="lg" className="w-full" disabled={upd.isPending} testId="button-save-profile">{upd.isPending ? "Saving..." : "Save"}</PillButton>
      </form>
    </BottomSheet>
  );
}

function InfoRow({ label, value, testId, trailing }: { label: string; value: React.ReactNode; testId?: string; trailing?: React.ReactNode }) {
  return (
    <div className="flex min-h-[52px] items-center gap-3 px-4 py-2.5">
      <span className="w-24 shrink-0 text-[14px] text-ink-3">{label}</span>
      <span className="min-w-0 flex-1 break-words text-right line-clamp-2 text-[15px] text-ink" data-testid={testId}>{value || "—"}</span>
      {trailing}
    </div>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [edit, setEdit] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const profile = useGetMyProfile();
  const card = useGetPulseCard();
  const status = useGetSystemStatus();
  const logout = useLogout({ mutation: { onSettled: () => { qc.clear(); router.push("/signin"); } } });

  if (profile.isLoading || card.isLoading) return <div className="space-y-4"><Shimmer className="h-7 w-32 rounded-lg" /><Shimmer className="h-40" /><RowsSkeleton rows={3} /></div>;
  if (profile.isError || !profile.data) return <ErrorState onRetry={() => profile.refetch()} />;
  const p = profile.data;
  const c = card.data;
  const blood = c?.bloodGroup || p.bloodGroup;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Profile"
        action={<PillButton size="sm" variant="outline" onClick={() => setEdit(true)} testId="button-edit-profile"><Pencil className="h-4 w-4" /> Edit</PillButton>}
        meta={status.data?.mode === "test" ? <span className="inline-flex items-center gap-1" data-testid="badge-test-mode"><FlaskConical className="h-3.5 w-3.5" /> Test mode · v{status.data.version}</span> : undefined}
      />

      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden rounded-3xl bg-[linear-gradient(150deg,#f53b2a_0%,#ff6a4a_60%,#ff9a4a_100%)] p-4 text-white shadow-float" data-testid="card-pulse">
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <div className="font-museo text-[13px] font-bold opacity-90">Pulse Card</div>
            <div className="mt-1 truncate font-domine text-[20px] font-bold leading-tight" data-testid="text-card-name">{c?.name || p.name}</div>
            <button onClick={() => { navigator.clipboard?.writeText(p.pulseId); toast({ title: "ID copied" }); }} className="-ml-2 mt-0.5 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 font-mono text-[13px] text-white/90" data-testid="button-copy-pulseid" aria-label="Copy PulseLine ID">
              {p.pulseId} <Copy className="h-3.5 w-3.5" />
            </button>
            {blood && <div className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[13px] font-semibold"><Droplet className="h-3.5 w-3.5" /><span data-testid="text-blood-group">{blood}</span></div>}
          </div>
          <button onClick={() => setQrOpen(true)} className="shrink-0 rounded-2xl bg-white p-2" aria-label="Show QR code" data-testid="qr-pulse">
            {c ? <QRCodeSVG value={c.qrPayload} size={108} fgColor="#231f24" bgColor="#ffffff" level="M" /> : <div className="grid h-[108px] w-[108px] place-items-center text-[12px] text-ink-3">Unavailable</div>}
          </button>
        </div>
      </motion.div>

      <section>
        <SectionHeader title="Health" />
        <ListGroup>
          <InfoRow label="Allergies" value={(c?.allergies ?? p.allergies).join(", ") || "None"} testId="text-allergies" />
          <InfoRow label="Conditions" value={(c?.conditions ?? p.conditions).join(", ") || "None"} testId="text-conditions" />
          <InfoRow
            label="Emergency"
            value={p.emergencyContactName ? `${p.emergencyContactName}${p.emergencyContactPhone ? ` · ${p.emergencyContactPhone}` : ""}` : "Not set"}
            testId="text-emergency"
            trailing={p.emergencyContactPhone ? (
              <a href={`tel:${p.emergencyContactPhone}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink" aria-label="Call emergency contact" data-testid="link-call-emergency"><Phone className="h-4 w-4" /></a>
            ) : undefined}
          />
        </ListGroup>
      </section>

      <section>
        <SectionHeader title="Phone calls" />
        <PhoneCallPanel compact />
      </section>

      <section>
        <SectionHeader title="Details" />
        <ListGroup>
          <InfoRow label="Email" value={p.email} />
          <InfoRow label="Phone" value={p.phone} />
          <InfoRow label="Age" value={p.age ? `${p.age} years` : null} />
          <InfoRow label="Gender" value={p.gender ? <span className="capitalize">{p.gender}</span> : null} />
          <InfoRow label="Height · Weight" value={p.heightCm || p.weightKg ? `${p.heightCm ?? "–"} cm · ${p.weightKg ?? "–"} kg` : null} />
          <InfoRow label="Home" value={[p.homeLocation?.address, p.city, p.state, p.pincode].filter(Boolean).join(", ") || null} testId="text-home-location" trailing={p.homeLocation ? <span className="shrink-0 rounded-full bg-[#e6f6ec] px-2 py-0.5 text-[11px] font-medium text-[#1f7a43]" data-testid="badge-home-pinned">On map</span> : undefined} />
          <InfoRow label="Language" value={p.language} />
        </ListGroup>
      </section>

      <PillButton variant="outline" size="lg" className="w-full text-brand-ink" onClick={() => logout.mutate()} disabled={logout.isPending} testId="button-logout"><LogOut className="h-4 w-4" /> Sign out</PillButton>

      <BottomSheet open={qrOpen} onOpenChange={setQrOpen} title="Pulse Card" description={p.pulseId}>
        <div className="flex justify-center pb-2">
          <div className="rounded-3xl border border-line bg-white p-4">
            {c && <QRCodeSVG value={c.qrPayload} size={240} fgColor="#231f24" bgColor="#ffffff" level="M" />}
          </div>
        </div>
      </BottomSheet>
      {edit && <EditSheet p={p} open={edit} onOpenChange={setEdit} />}
    </div>
  );
}
