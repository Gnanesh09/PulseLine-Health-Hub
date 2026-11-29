"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Plus } from "lucide-react";
import {
  getGetMyProfileQueryKey,
  getGetSessionQueryKey,
  useGetMyProfile,
  useUpdateMyProfile,
  type PatientProfileUpdate,
} from "@workspace/api-client-react";
import { useAreaGuard } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { Chip, Field, GlobalKeyframes, PulseGlyph, errMsg, fieldCls } from "@/components/patient/kit";
import { useToast } from "@/hooks/use-toast";

const CONDITIONS = ["Diabetes", "Hypertension", "Heart disease", "Kidney disease", "Thyroid", "Asthma", "Arthritis", "High cholesterol"];
const ALLERGIES = ["Penicillin", "Sulfa drugs", "Aspirin", "Peanuts", "Dust", "Pollen", "Shellfish", "Latex"];
const BLOOD = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];
const LANGS = ["English", "Hindi", "Tamil", "Telugu", "Bengali", "Marathi", "Kannada", "Malayalam", "Gujarati"];
const TOTAL = 7;

type Form = {
  dateOfBirth: string; gender: string; city: string; state: string; pincode: string; language: string;
  bloodGroup: string; heightCm: string; weightKg: string; conditions: string[]; hasAllergies: boolean | null;
  allergies: string[]; emergencyContactName: string; emergencyContactPhone: string;
};

function ChipAdder({ value, onChange, presets, testId }: { value: string[]; onChange: (v: string[]) => void; presets: string[]; testId: string }) {
  const [custom, setCustom] = useState("");
  const toggle = (c: string) => onChange(value.includes(c) ? value.filter((x) => x !== c) : [...value, c]);
  const all = Array.from(new Set([...presets, ...value]));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">{all.map((c) => <Chip key={c} active={value.includes(c)} onClick={() => toggle(c)} testId={`chip-${testId}-${c}`}>{c}</Chip>)}</div>
      <div className="flex gap-2">
        <input value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && custom.trim()) { e.preventDefault(); onChange([...value, custom.trim()]); setCustom(""); } }} placeholder="Add another" className={fieldCls} data-testid={`input-${testId}-custom`} />
        <button type="button" onClick={() => { if (custom.trim()) { onChange([...value, custom.trim()]); setCustom(""); } }} className="grid w-12 shrink-0 place-items-center rounded-2xl bg-[#231f24] text-white" data-testid={`button-${testId}-add`}><Plus className="h-5 w-5" /></button>
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  const { ready } = useAreaGuard("patient");
  const router = useRouter();
  const qc = useQueryClient();
  const { toast } = useToast();
  const profile = useGetMyProfile({ query: { enabled: ready, queryKey: getGetMyProfileQueryKey() } });
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const init = useRef(false);
  const [f, setF] = useState<Form>({ dateOfBirth: "", gender: "", city: "", state: "", pincode: "", language: "English", bloodGroup: "", heightCm: "", weightKg: "", conditions: [], hasAllergies: null, allergies: [], emergencyContactName: "", emergencyContactPhone: "" });
  const upd = useUpdateMyProfile();

  useEffect(() => {
    const p = profile.data;
    if (!p || init.current) return;
    init.current = true;
    if (p.onboardingComplete) { router.replace("/app"); return; }
    setStep(Math.min(Math.max(p.onboardingStep || 0, 0), TOTAL - 1));
    setF((o) => ({
      ...o, dateOfBirth: p.dateOfBirth?.slice(0, 10) || "", gender: p.gender || "", city: p.city || "", state: p.state || "", pincode: p.pincode || "",
      language: p.language || "English", bloodGroup: p.bloodGroup || "", heightCm: p.heightCm?.toString() || "", weightKg: p.weightKg?.toString() || "",
      conditions: p.conditions || [], hasAllergies: p.hasAllergies ?? null, allergies: p.allergies || [],
      emergencyContactName: p.emergencyContactName || "", emergencyContactPhone: p.emergencyContactPhone || "",
    }));
  }, [profile.data, router]);

  const payloadFor = (s: number): PatientProfileUpdate => {
    switch (s) {
      case 0: return { dateOfBirth: f.dateOfBirth || undefined, gender: f.gender || undefined };
      case 1: return { city: f.city || undefined, state: f.state || undefined, pincode: f.pincode || undefined, language: f.language || undefined };
      case 2: return { bloodGroup: f.bloodGroup || undefined, heightCm: f.heightCm ? Number(f.heightCm) : undefined, weightKg: f.weightKg ? Number(f.weightKg) : undefined };
      case 3: return { conditions: f.conditions };
      case 4: return { hasAllergies: f.hasAllergies ?? undefined, allergies: f.hasAllergies ? f.allergies : [] };
      case 5: return { emergencyContactName: f.emergencyContactName || undefined, emergencyContactPhone: f.emergencyContactPhone || undefined };
      default: return {};
    }
  };

  const next = (skip = false) => {
    const nextStep = step + 1;
    const data: PatientProfileUpdate = { ...(skip ? {} : payloadFor(step)), onboardingStep: nextStep };
    if (nextStep >= TOTAL) data.onboardingComplete = true;
    upd.mutate({ data }, {
      onSuccess: async () => {
        if (nextStep >= TOTAL) {
          await qc.invalidateQueries({ queryKey: getGetSessionQueryKey() });
          await qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
          router.push("/app");
          return;
        }
        setDir(1); setStep(nextStep);
      },
      onError: (e) => toast({ title: "Could not save", description: errMsg(e), variant: "destructive" }),
    });
  };
  const back = () => { if (step > 0) { setDir(-1); setStep(step - 1); } };
  const name = profile.data?.name.split(" ")[0] || "there";

  if (!ready || profile.isLoading) {
    return <div className="min-h-[100dvh] grid place-items-center bg-[#fdf8f4]"><GlobalKeyframes /><PulseGlyph className="w-40 h-8" animate /></div>;
  }

  const screens: { q: ReactNode; sub: string; body: ReactNode; skippable?: boolean; canNext?: boolean }[] = [
    {
      q: <>Hi {name}. <span className="text-[#f53b2a]">Let&apos;s get to know you.</span></>, sub: "So every doctor sees the right person.",
      body: (
        <div className="space-y-5">
          <Field label="Date of birth"><input type="date" value={f.dateOfBirth} onChange={(e) => setF({ ...f, dateOfBirth: e.target.value })} className={fieldCls} data-testid="input-dob" /></Field>
          <Field label="Gender"><div className="flex flex-wrap gap-2">{["Female", "Male", "Other", "Prefer not to say"].map((g) => <Chip key={g} active={f.gender === g} onClick={() => setF({ ...f, gender: g })} testId={`chip-gender-${g}`}>{g}</Chip>)}</div></Field>
        </div>
      ), skippable: true,
    },
    {
      q: <>Where do you <span className="text-[#f53b2a]">live?</span></>, sub: "We'll find hospitals and pharmacies near you.",
      body: (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="City"><input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} placeholder="Pune" className={fieldCls} data-testid="input-city" /></Field>
            <Field label="State"><input value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} placeholder="Maharashtra" className={fieldCls} data-testid="input-state" /></Field>
          </div>
          <Field label="Pincode"><input inputMode="numeric" maxLength={6} value={f.pincode} onChange={(e) => setF({ ...f, pincode: e.target.value.replace(/\D/g, "") })} placeholder="411001" className={fieldCls} data-testid="input-pincode" /></Field>
          <Field label="Language you're most comfortable in"><div className="flex flex-wrap gap-2">{LANGS.map((l) => <Chip key={l} active={f.language === l} onClick={() => setF({ ...f, language: l })} testId={`chip-lang-${l}`}>{l}</Chip>)}</div></Field>
        </div>
      ), skippable: true,
    },
    {
      q: <>A few <span className="text-[#f53b2a]">body basics.</span></>, sub: "Useful in an emergency. Skip what you don't know.",
      body: (
        <div className="space-y-5">
          <Field label="Blood group"><div className="grid grid-cols-4 gap-2">{BLOOD.map((b) => (
            <motion.button type="button" whileTap={{ scale: 0.92 }} key={b} onClick={() => setF({ ...f, bloodGroup: b })} className={cn("rounded-2xl py-3 font-museo font-bold text-lg border", f.bloodGroup === b ? "bg-[#f53b2a] text-white border-[#f53b2a]" : "bg-white border-[#efe2da]")} data-testid={`button-blood-${b}`}>{b}</motion.button>
          ))}</div></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Height (cm)"><input type="number" value={f.heightCm} onChange={(e) => setF({ ...f, heightCm: e.target.value })} placeholder="165" className={fieldCls} data-testid="input-height" /></Field>
            <Field label="Weight (kg)"><input type="number" value={f.weightKg} onChange={(e) => setF({ ...f, weightKg: e.target.value })} placeholder="68" className={fieldCls} data-testid="input-weight" /></Field>
          </div>
        </div>
      ), skippable: true,
    },
    {
      q: <>Any <span className="text-[#f53b2a]">ongoing conditions?</span></>, sub: "Tap all that apply. You can change these any time.",
      body: <ChipAdder value={f.conditions} onChange={(v) => setF({ ...f, conditions: v })} presets={CONDITIONS} testId="condition" />, skippable: true,
    },
    {
      q: <>Are you <span className="text-[#f53b2a]">allergic</span> to anything?</>, sub: "Medicines, foods, anything that's caused a reaction.",
      body: (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            {[{ v: true, l: "Yes" }, { v: false, l: "No, none" }].map(({ v, l }) => (
              <motion.button type="button" whileTap={{ scale: 0.95 }} key={l} onClick={() => setF({ ...f, hasAllergies: v })} className={cn("rounded-3xl py-6 font-righteous text-xl border-2", f.hasAllergies === v ? "border-[#f53b2a] bg-[#fff1ee] text-[#c4281a]" : "border-[#efe2da] bg-white")} data-testid={`button-allergy-${v ? "yes" : "no"}`}>{l}</motion.button>
            ))}
          </div>
          <AnimatePresence>{f.hasAllergies && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <ChipAdder value={f.allergies} onChange={(v) => setF({ ...f, allergies: v })} presets={ALLERGIES} testId="allergy" />
            </motion.div>
          )}</AnimatePresence>
        </div>
      ), canNext: f.hasAllergies !== null,
    },
    {
      q: <>Who should we call <span className="text-[#f53b2a]">if you need help?</span></>, sub: "Shown on your Pulse Card for hospitals.",
      body: (
        <div className="space-y-4">
          <Field label="Their name"><input value={f.emergencyContactName} onChange={(e) => setF({ ...f, emergencyContactName: e.target.value })} placeholder="Ananya Sharma" className={fieldCls} data-testid="input-emergency-name" /></Field>
          <Field label="Their phone"><input type="tel" value={f.emergencyContactPhone} onChange={(e) => setF({ ...f, emergencyContactPhone: e.target.value })} placeholder="+91 98xxx xxxxx" className={fieldCls} data-testid="input-emergency-phone" /></Field>
        </div>
      ), skippable: true,
    },
    {
      q: <>You&apos;re <span className="text-[#f53b2a]">on the line.</span></>, sub: "Your health story now travels with you — to every hospital, every city.",
      body: (
        <div className="flex flex-col items-center py-6">
          <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 14 }}>
            <Image src="/pulselinelogo.png" alt="" width={150} height={150} className="object-contain" />
          </motion.div>
          <PulseGlyph className="mt-4 w-56 h-10" animate />
        </div>
      ),
    },
  ];
  const s = screens[step];
  const last = step === TOTAL - 1;

  return (
    <div className="min-h-[100dvh] bg-[radial-gradient(circle_at_90%_0%,#fff0c7_0,transparent_45%),#fdf8f4]">
      <GlobalKeyframes />
      <div className="mx-auto flex min-h-[100dvh] max-w-[520px] flex-col px-6 pt-6 pb-8">
        <div className="flex items-center gap-3">
          <button onClick={back} disabled={step === 0} className="grid h-10 w-10 place-items-center rounded-full bg-white border border-[#efe2da] disabled:opacity-0" data-testid="button-back" aria-label="Back"><ArrowLeft className="h-4 w-4" /></button>
          <div className="flex flex-1 gap-1.5" data-testid="progress-onboarding">
            {Array.from({ length: TOTAL }).map((_, i) => (
              <div key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#f1e2d9]">
                <motion.div className="h-full bg-[#f53b2a]" initial={false} animate={{ width: i <= step ? "100%" : "0%" }} transition={{ duration: 0.4 }} />
              </div>
            ))}
          </div>
          {s.skippable ? <button onClick={() => next(true)} className="text-[13px] text-muted-foreground px-2" data-testid="button-skip">Skip</button> : <span className="w-10" />}
        </div>

        <div className="relative flex-1 mt-10">
          <AnimatePresence mode="wait" custom={dir}>
            <motion.div key={step} custom={dir} initial={{ opacity: 0, x: dir * 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -40 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
              <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-2">Step {step + 1} of {TOTAL}</div>
              <h1 className="font-domine text-[30px] font-bold leading-[1.15]" data-testid="text-onboarding-question">{s.q}</h1>
              <p className="text-[14px] text-muted-foreground mt-2 mb-8">{s.sub}</p>
              {s.body}
            </motion.div>
          </AnimatePresence>
        </div>

        <motion.button whileTap={{ scale: 0.97 }} onClick={() => next(false)} disabled={upd.isPending || s.canNext === false} className="mt-8 flex w-full items-center justify-center gap-2 rounded-full bg-[#f53b2a] py-4 font-righteous text-lg text-white shadow-[0_14px_30px_-12px_rgba(245,59,42,0.7)] disabled:opacity-50" data-testid="button-next">
          {upd.isPending ? "Saving..." : last ? <>Open my PulseLine <Check className="h-5 w-5" /></> : <>Continue <ArrowRight className="h-5 w-5" /></>}
        </motion.button>
      </div>
    </div>
  );
}
