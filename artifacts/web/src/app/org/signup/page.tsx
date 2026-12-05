"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Building2, Stethoscope, Microscope, Pill as PillIcon, CheckCircle2, ArrowRight } from "lucide-react";
import { useSignupOrganization, type OrganizationType } from "@workspace/api-client-react";
import { Wordmark, PulseTrace, field, btn, errMsg } from "@/components/org/kit";
import { cn } from "@/lib/utils";
import { LocationPicker, emptyLocation, hasPoint, type PickedLocation } from "@/components/location/location-picker";

const TYPES: { id: OrganizationType; label: string; icon: typeof Building2; sub: string }[] = [
  { id: "hospital", label: "Hospital", icon: Building2, sub: "Multi-department care" },
  { id: "clinic", label: "Clinic", icon: Stethoscope, sub: "OPD & specialists" },
  { id: "diagnostic", label: "Diagnostic", icon: Microscope, sub: "Labs & imaging" },
  { id: "pharmacy", label: "Pharmacy", icon: PillIcon, sub: "Dispensing & refills" },
];

export default function OrgSignupPage() {
  const signup = useSignupOrganization();
  const [type, setType] = useState<OrganizationType>("hospital");
  const [f, setF] = useState({ organizationName: "", registrationNumber: "", email: "", phone: "", adminName: "", password: "" });
  const [place, setPlace] = useState<PickedLocation>(emptyLocation);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!hasPoint(place)) {
      setError("Drop a pin on your organization's location so patients nearby can find you.");
      return;
    }
    signup.mutate(
      {
        data: {
          ...f,
          type,
          registrationNumber: f.registrationNumber || undefined,
          address: place.address.trim() || undefined,
          city: place.city.trim(),
          state: place.state.trim() || undefined,
          pincode: place.pincode || undefined,
          latitude: place.latitude!,
          longitude: place.longitude!,
          locationAccuracyM: place.accuracyM ?? undefined,
        },
      },
      { onSuccess: () => setDone(true), onError: (err) => setError(errMsg(err)) },
    );
  };

  const L = ({ children }: { children: React.ReactNode }) => <span className="mb-1.5 block text-xs font-medium text-ink-2">{children}</span>;

  return (
    <main className="min-h-[100dvh] bg-[#fdf9f6]">
      <div className="grid min-h-[100dvh] lg:grid-cols-[420px_1fr]">
        <aside className="relative hidden overflow-hidden bg-[#f53b2a] p-10 text-white lg:flex lg:flex-col">
          <div className="rounded-2xl bg-white/95 px-3 py-2 w-fit"><Wordmark /></div>
          <div className="mt-auto">
            <div className="font-homemade_apple text-lg text-[#ffe08a]">for the people who heal</div>
            <h1 className="mt-4 font-domine text-4xl font-bold leading-tight">Every patient walks in with their whole story.</h1>
            <p className="mt-4 text-white/80">Scan a PulseLine QR and get an AI brief of records, medicines and allergies in seconds — before the patient sits down.</p>
            <PulseTrace className="mt-10 h-12 text-[#ffc83d]" />
          </div>
          <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#ffc83d]/25 blur-2xl" />
        </aside>
        <div className="px-5 py-10 sm:px-12">
          <div className="mb-8 lg:hidden"><Wordmark /></div>
          <AnimatePresence mode="wait">
            {done ? (
              <motion.div key="done" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="mx-auto mt-16 max-w-lg text-center" data-testid="signup-submitted">
                <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", delay: 0.15 }} className="mx-auto mb-6 grid h-20 w-20 place-items-center rounded-[28px] bg-[#fff4d6]">
                  <CheckCircle2 className="h-10 w-10 text-[#f53b2a]" />
                </motion.div>
                <h2 className="font-domine text-3xl font-bold">Submitted — awaiting PulseLine approval</h2>
                <p className="mt-3 text-ink-3">
                  We'll review <b className="text-foreground">{f.organizationName}</b>. Once approved, <b className="text-foreground">{f.email}</b> becomes the organization admin and can add doctors, nurses and front desk staff.
                </p>
                <Link href="/signin" className={`${btn.primary} mt-8`} data-testid="link-signin">Go to sign in <ArrowRight className="h-4 w-4" /></Link>
              </motion.div>
            ) : (
              <motion.form key="form" onSubmit={submit} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mx-auto max-w-2xl space-y-8">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#f53b2a]">Join the network</div>
                  <h1 className="mt-1 font-domine text-3xl font-bold">Register your organization</h1>
                  <p className="mt-1 text-sm text-ink-3">Already registered? <Link href="/signin" className="font-medium text-[#f53b2a] hover:underline">Sign in</Link></p>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {TYPES.map((t) => (
                    <button type="button" key={t.id} onClick={() => setType(t.id)} data-testid={`type-${t.id}`}
                      className={cn("rounded-2xl border p-3 text-left transition active:scale-[0.98]", type === t.id ? "border-[#f53b2a] bg-[#fff0ea] ring-4 ring-[#f53b2a]/10" : "border-[#efd9cd] bg-white hover:border-[#f5b8ad]")}>
                      <t.icon className={cn("h-5 w-5", type === t.id ? "text-[#f53b2a]" : "text-[#8a6a60]")} />
                      <div className="mt-2 text-sm font-semibold">{t.label}</div>
                      <div className="text-[11px] text-ink-3">{t.sub}</div>
                    </button>
                  ))}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="sm:col-span-2"><L>Organization name</L><input required className={field} value={f.organizationName} onChange={set("organizationName")} placeholder="Sahyadri Heart Clinic" data-testid="input-org-name" /></label>
                  <label><L>Registration number</L><input className={field} value={f.registrationNumber} onChange={set("registrationNumber")} placeholder="MH/CE/2019/04417" data-testid="input-reg" /></label>
                  <label><L>Phone</L><input required className={field} value={f.phone} onChange={set("phone")} placeholder="+91 98201 44610" data-testid="input-phone" /></label>
                </div>
                <div>
                  <div className="text-sm font-semibold">Location</div>
                  <p className="mb-3 text-xs text-ink-3">Patients nearby and emergency SOS alerts are matched by this exact spot. Stand inside the building and use your location, or search and drag the pin.</p>
                  <LocationPicker value={place} onChange={setPlace} inputClassName={field} label={(t) => <L>{t}</L>} pinLabel="building" required />
                </div>
                <div className="rounded-2xl border border-[#ffe3a3] bg-[#fffaf0] p-5">
                  <div className="mb-4 text-sm font-semibold text-[#7a5200]">Organization admin login</div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label><L>Admin name</L><input required className={field} value={f.adminName} onChange={set("adminName")} placeholder="Dr. Meera Kulkarni" data-testid="input-admin-name" /></label>
                    <label><L>Email</L><input required type="email" className={field} value={f.email} onChange={set("email")} placeholder="admin@sahyadriheart.in" data-testid="input-email" /></label>
                    <label className="sm:col-span-2"><L>Password (min 6)</L><input required minLength={6} type="password" className={field} value={f.password} onChange={set("password")} data-testid="input-password" /></label>
                  </div>
                </div>
                {error && <div className="rounded-xl bg-[#fff0ea] px-3 py-2 text-sm text-[#c4271a]" data-testid="text-error">{error}</div>}
                <button type="submit" disabled={signup.isPending} className={`${btn.primary} w-full py-3 font-righteous text-base tracking-wide`} data-testid="button-submit">
                  {signup.isPending ? "Submitting..." : "Submit for approval"}
                </button>
              </motion.form>
            )}
          </AnimatePresence>
        </div>
      </div>
    </main>
  );
}
