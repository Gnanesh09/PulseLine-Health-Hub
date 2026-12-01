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
const TOTAL = 10;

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
        <button type="button" onClick={() => { if (custom.trim()) { onChange([...value, custom.trim()]); setCustom(""); } }} className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-ink text-white" aria-label="Add" data-testid={`button-${testId}-add`}><Plus className="h-5 w-5" /></button>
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
    // Sign-up saves step 1, but the birthday question is step 0: ask it if it's still empty.
    const saved = p.onboardingStep === 1 && !p.dateOfBirth ? 0 : p.onboardingStep || 0;
    setStep(Math.min(Math.max(saved, 0), TOTAL - 1));
    setF((o) => ({
      ...o, dateOfBirth: p.dateOfBirth?.slice(0, 10) || "", gender: p.gender || "", city: p.city || "", state: p.state || "", pincode: p.pincode || "",
      language: p.language || "English", bloodGroup: p.bloodGroup || "", heightCm: p.heightCm?.toString() || "", weightKg: p.weightKg?.toString() || "",
      conditions: p.conditions || [], hasAllergies: p.hasAllergies ?? null, allergies: p.allergies || [],
      emergencyContactName: p.emergencyContactName || "", emergencyContactPhone: p.emergencyContactPhone || "",
    }));
  }, [profile.data, router]);

  const payloadFor = (s: number): PatientProfileUpdate => {
    switch (s) {
      case 0: return { dateOfBirth: f.dateOfBirth || undefined };
      case 1: return { gender: f.gender || undefined };
      case 2: return { city: f.city || undefined, state: f.state || undefined, pincode: f.pincode || undefined };
      case 3: return { language: f.language || undefined };
      case 4: return { bloodGroup: f.bloodGroup || undefined };
      case 5: return { heightCm: f.heightCm ? Number(f.heightCm) : undefined, weightKg: f.weightKg ? Number(f.weightKg) : undefined };
      case 6: return { conditions: f.conditions };
      case 7: return { hasAllergies: f.hasAllergies ?? undefined, allergies: f.hasAllergies ? f.allergies : [] };
      case 8: return { emergencyContactName: f.emergencyContactName || undefined, emergencyContactPhone: f.emergencyContactPhone || undefined };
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
    return <div className="grid min-h-[100dvh] place-items-center bg-canvas"><GlobalKeyframes /><PulseGlyph className="h-8 w-40" animate /></div>;
  }

  const choice = (active: boolean) => cn("h-14 rounded-2xl border text-[16px] font-medium transition-colors", active ? "border-[#f53b2a] bg-brand-soft text-brand-ink" : "border-line-strong bg-surface text-ink hover:border-ink-3");

  const screens: { q: ReactNode; body: ReactNode; skippable?: boolean; canNext?: boolean }[] = [
    {
      q: <>Hi {name}. When were you born?</>,
      body: <Field label="Date of birth"><input type="date" value={f.dateOfBirth} onChange={(e) => setF({ ...f, dateOfBirth: e.target.value })} className={fieldCls} data-testid="input-dob" /></Field>,
      skippable: true,
    },
    {
      q: "Your gender",
      body: (
        <div className="grid grid-cols-2 gap-2">
          {["Female", "Male", "Other", "Prefer not to say"].map((g) => (
            <motion.button type="button" whileTap={{ scale: 0.97 }} key={g} onClick={() => setF({ ...f, gender: g })} aria-pressed={f.gender === g} className={choice(f.gender === g)} data-testid={`chip-gender-${g}`}>{g}</motion.button>
          ))}
        </div>
      ),
      skippable: true,
    },
    {
      q: "Where do you live?",
      body: (
        <div className="space-y-4">
          <Field label="City"><input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} placeholder="Pune" className={fieldCls} data-testid="input-city" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="State"><input value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} placeholder="Maharashtra" className={fieldCls} data-testid="input-state" /></Field>
            <Field label="Pincode"><input inputMode="numeric" maxLength={6} value={f.pincode} onChange={(e) => setF({ ...f, pincode: e.target.value.replace(/\D/g, "") })} placeholder="411001" className={fieldCls} data-testid="input-pincode" /></Field>
          </div>
        </div>
      ),
      skippable: true,
    },
    {
      q: "Preferred language",
      body: <div className="flex flex-wrap gap-2">{LANGS.map((l) => <Chip key={l} active={f.language === l} onClick={() => setF({ ...f, language: l })} testId={`chip-lang-${l}`}>{l}</Chip>)}</div>,
      skippable: true,
    },
    {
      q: "Blood group",
      body: (
        <div className="grid grid-cols-4 gap-2">
          {BLOOD.map((b) => (
            <motion.button type="button" whileTap={{ scale: 0.95 }} key={b} onClick={() => setF({ ...f, bloodGroup: b })} aria-pressed={f.bloodGroup === b} className={cn("h-14 rounded-2xl border text-[17px] font-semibold transition-colors", f.bloodGroup === b ? "border-[#f53b2a] bg-[#f53b2a] text-white" : "border-line-strong bg-surface text-ink")} data-testid={`button-blood-${b}`}>{b}</motion.button>
          ))}
        </div>
      ),
      skippable: true,
    },
    {
      q: "Height and weight",
      body: (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Height (cm)"><input type="number" inputMode="numeric" value={f.heightCm} onChange={(e) => setF({ ...f, heightCm: e.target.value })} placeholder="165" className={fieldCls} data-testid="input-height" /></Field>
          <Field label="Weight (kg)"><input type="number" inputMode="numeric" value={f.weightKg} onChange={(e) => setF({ ...f, weightKg: e.target.value })} placeholder="68" className={fieldCls} data-testid="input-weight" /></Field>
        </div>
      ),
      skippable: true,
    },
    {
      q: "Any ongoing conditions?",
      body: <ChipAdder value={f.conditions} onChange={(v) => setF({ ...f, conditions: v })} presets={CONDITIONS} testId="condition" />,
      skippable: true,
    },
    {
      q: "Any allergies?",
      body: (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2">
            {[{ v: true, l: "Yes" }, { v: false, l: "No" }].map(({ v, l }) => (
              <motion.button type="button" whileTap={{ scale: 0.97 }} key={l} onClick={() => setF({ ...f, hasAllergies: v })} aria-pressed={f.hasAllergies === v} className={choice(f.hasAllergies === v)} data-testid={`button-allergy-${v ? "yes" : "no"}`}>{l}</motion.button>
            ))}
          </div>
          <AnimatePresence>{f.hasAllergies && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <ChipAdder value={f.allergies} onChange={(v) => setF({ ...f, allergies: v })} presets={ALLERGIES} testId="allergy" />
            </motion.div>
          )}</AnimatePresence>
        </div>
      ),
      canNext: f.hasAllergies !== null,
    },
    {
      q: "Emergency contact",
      body: (
        <div className="space-y-4">
          <Field label="Name"><input value={f.emergencyContactName} onChange={(e) => setF({ ...f, emergencyContactName: e.target.value })} placeholder="Ananya Sharma" className={fieldCls} data-testid="input-emergency-name" /></Field>
          <Field label="Phone"><input type="tel" value={f.emergencyContactPhone} onChange={(e) => setF({ ...f, emergencyContactPhone: e.target.value })} placeholder="+91 98xxx xxxxx" className={fieldCls} data-testid="input-emergency-phone" /></Field>
        </div>
      ),
      skippable: true,
    },
    {
      q: "You're all set",
      body: (
        <div className="flex flex-col items-center py-6">
          <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 14 }}>
            <Image src="/pulselinelogo.png" alt="" width={120} height={120} className="object-contain" />
          </motion.div>
          <PulseGlyph className="mt-4 h-10 w-56" animate />
        </div>
      ),
    },
  ];
  const s = screens[step];
  const last = step === TOTAL - 1;

  return (
    <div className="pl-app min-h-[100dvh] bg-canvas text-ink">
      <GlobalKeyframes />
      <div className="mx-auto flex min-h-[100dvh] max-w-[480px] flex-col px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-3">
        <div className="flex h-14 items-center gap-2">
          <button onClick={back} disabled={step === 0} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink hover:bg-subtle disabled:invisible" data-testid="button-back" aria-label="Back"><ArrowLeft className="h-5 w-5" /></button>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={1} aria-valuemax={TOTAL} aria-valuenow={step + 1} aria-label={`Step ${step + 1} of ${TOTAL}`} data-testid="progress-onboarding">
            <motion.div className="h-full rounded-full bg-[#f53b2a]" initial={false} animate={{ width: `${((step + 1) / TOTAL) * 100}%` }} transition={{ duration: 0.4 }} />
          </div>
          {s.skippable ? <button onClick={() => next(true)} className="h-11 shrink-0 rounded-full px-3 text-[14px] font-medium text-ink-3 hover:bg-subtle" data-testid="button-skip">Skip</button> : <span className="w-11 shrink-0" />}
        </div>

        <div className="relative mt-8 flex-1">
          <AnimatePresence mode="wait" custom={dir}>
            <motion.div key={step} custom={dir} initial={{ opacity: 0, x: dir * 32 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -32 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
              <h1 className="mb-6 font-domine text-[26px] font-bold leading-tight" data-testid="text-onboarding-question">{s.q}</h1>
              {s.body}
            </motion.div>
          </AnimatePresence>
        </div>

        <motion.button whileTap={{ scale: 0.98 }} onClick={() => next(false)} disabled={upd.isPending || s.canNext === false} className="mt-8 flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#f53b2a] text-[16px] font-semibold text-white hover:bg-[#e2301f] disabled:opacity-50" data-testid="button-next">
          {upd.isPending ? "Saving..." : last ? <>Open PulseLine <Check className="h-5 w-5" /></> : <>Continue <ArrowRight className="h-5 w-5" /></>}
        </motion.button>
      </div>
    </div>
  );
}
