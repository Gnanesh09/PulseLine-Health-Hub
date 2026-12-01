/**
 * First-time setup after sign-up: the same 10 questions as the web app
 * (artifacts/web/src/app/onboarding). Each step is saved as you go, so you can
 * close the app and pick up where you left off. Most steps can be skipped.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetMyProfileQueryKey,
  getGetPatientHomeQueryKey,
  getGetSessionQueryKey,
  useGetMyProfile,
  useUpdateMyProfile,
  type PatientProfileUpdate,
} from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { AppText, Button, Chip, ErrorState, Field, Illustration, PressableScale, Skeleton, useBottomInset, useTopInset } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { fonts } from '@/constants/typography';
import { radius, space } from '@/constants/layout';

const CONDITIONS = ['Diabetes', 'Hypertension', 'Heart disease', 'Kidney disease', 'Thyroid', 'Asthma', 'Arthritis', 'High cholesterol'];
const ALLERGIES = ['Penicillin', 'Sulfa drugs', 'Aspirin', 'Peanuts', 'Dust', 'Pollen', 'Shellfish', 'Latex'];
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];
const LANGS = ['English', 'Hindi', 'Tamil', 'Telugu', 'Bengali', 'Marathi', 'Kannada', 'Malayalam', 'Gujarati'];
const GENDERS = ['Female', 'Male', 'Other', 'Prefer not to say'];
const TOTAL = 10;

type Form = {
  day: string;
  month: string;
  year: string;
  gender: string;
  city: string;
  state: string;
  pincode: string;
  language: string;
  bloodGroup: string;
  heightCm: string;
  weightKg: string;
  conditions: string[];
  hasAllergies: boolean | null;
  allergies: string[];
  ecName: string;
  ecPhone: string;
};

const EMPTY: Form = {
  day: '',
  month: '',
  year: '',
  gender: '',
  city: '',
  state: '',
  pincode: '',
  language: 'English',
  bloodGroup: '',
  heightCm: '',
  weightKg: '',
  conditions: [],
  hasAllergies: null,
  allergies: [],
  ecName: '',
  ecPhone: '',
};

const digits = (v: string) => v.replace(/\D/g, '');

/** "YYYY-MM-DD" if the three boxes make a real past date, otherwise null. */
function dobFrom(f: Form): string | null {
  const d = Number(f.day);
  const m = Number(f.month);
  const y = Number(f.year);
  if (!d || !m || f.year.length !== 4) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  if (date.getTime() > Date.now() || y < 1900) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export default function Onboarding() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const qc = useQueryClient();
  const profile = useGetMyProfile();
  const save = useUpdateMyProfile();
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  // Resume from the saved step with whatever was already filled in.
  useEffect(() => {
    const p = profile.data;
    if (!p || loaded.current) return;
    loaded.current = true;
    if (p.onboardingComplete) {
      router.replace('/');
      return;
    }
    // Sign-up saves step 1, but the birthday question is step 0: ask it if it's still empty.
    const saved = p.onboardingStep === 1 && !p.dateOfBirth ? 0 : p.onboardingStep || 0;
    setStep(Math.min(Math.max(saved, 0), TOTAL - 1));
    const [y = '', m = '', d = ''] = (p.dateOfBirth ?? '').slice(0, 10).split('-');
    setF({
      day: d,
      month: m,
      year: y,
      gender: p.gender ?? '',
      city: p.city ?? '',
      state: p.state ?? '',
      pincode: p.pincode ?? '',
      language: p.language || 'English',
      bloodGroup: p.bloodGroup ?? '',
      heightCm: p.heightCm?.toString() ?? '',
      weightKg: p.weightKg?.toString() ?? '',
      conditions: p.conditions ?? [],
      hasAllergies: p.hasAllergies ?? null,
      allergies: p.allergies ?? [],
      ecName: p.emergencyContactName ?? '',
      ecPhone: p.emergencyContactPhone ?? '',
    });
  }, [profile.data]);

  const dob = dobFrom(f);
  const dobTyped = !!(f.day || f.month || f.year);

  const payloadFor = (s: number): PatientProfileUpdate => {
    switch (s) {
      case 0:
        return dob ? { dateOfBirth: dob } : {};
      case 1:
        return f.gender ? { gender: f.gender } : {};
      case 2:
        return {
          ...(f.city.trim() ? { city: f.city.trim() } : {}),
          ...(f.state.trim() ? { state: f.state.trim() } : {}),
          ...(f.pincode ? { pincode: f.pincode } : {}),
        };
      case 3:
        return f.language ? { language: f.language } : {};
      case 4:
        return f.bloodGroup ? { bloodGroup: f.bloodGroup } : {};
      case 5:
        return {
          ...(Number(f.heightCm) > 0 ? { heightCm: Number(f.heightCm) } : {}),
          ...(Number(f.weightKg) > 0 ? { weightKg: Number(f.weightKg) } : {}),
        };
      case 6:
        return { conditions: f.conditions };
      case 7:
        return { hasAllergies: f.hasAllergies ?? undefined, allergies: f.hasAllergies ? f.allergies : [] };
      case 8:
        return {
          ...(f.ecName.trim() ? { emergencyContactName: f.ecName.trim() } : {}),
          ...(f.ecPhone.trim() ? { emergencyContactPhone: f.ecPhone.trim() } : {}),
        };
      default:
        return {};
    }
  };

  const next = (skip = false) => {
    setError(null);
    const nextStep = step + 1;
    const data: PatientProfileUpdate = { ...(skip ? {} : payloadFor(step)), onboardingStep: nextStep };
    const finishing = nextStep >= TOTAL;
    if (finishing) data.onboardingComplete = true;
    save.mutate(
      { data },
      {
        onSuccess: async () => {
          if (finishing) {
            haptic.success();
            await Promise.all([
              qc.invalidateQueries({ queryKey: getGetSessionQueryKey() }),
              qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() }),
              qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() }),
            ]);
            router.replace('/');
            return;
          }
          haptic.tap();
          setStep(nextStep);
        },
        onError: (e) => {
          haptic.error();
          setError(errorMessage(e, 'Could not save. Please try again.'));
        },
      },
    );
  };

  const back = () => {
    setError(null);
    if (step > 0) setStep(step - 1);
  };

  if (profile.isLoading) {
    return (
      <View style={[styles.fill, { backgroundColor: c.canvas, paddingTop: top + space.lg, paddingHorizontal: space.page, gap: space.xl }]}>
        <Skeleton height={6} radius={3} />
        <Skeleton width={240} height={30} />
        <Skeleton height={54} radius={radius.md} />
        <Skeleton height={54} radius={radius.md} />
      </View>
    );
  }
  if (profile.isError) {
    return (
      <View style={[styles.fill, { backgroundColor: c.canvas, paddingTop: top + space.xl, paddingHorizontal: space.page }]}>
        <ErrorState message={errorMessage(profile.error)} onRetry={() => profile.refetch()} />
      </View>
    );
  }

  const name = profile.data?.name?.split(' ')[0] || 'there';
  const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const screens: { q: string; hint?: string; body: React.ReactNode; skippable?: boolean; canNext?: boolean }[] = [
    {
      q: `Hi ${name}. When were you born?`,
      hint: 'Doctors use your age to read lab results correctly.',
      body: (
        <View style={styles.row}>
          <DateBox testID="input-dob-day" label="Day" placeholder="DD" value={f.day} max={2} onChange={(v) => set('day', v)} />
          <DateBox testID="input-dob-month" label="Month" placeholder="MM" value={f.month} max={2} onChange={(v) => set('month', v)} />
          <DateBox testID="input-dob-year" label="Year" placeholder="YYYY" value={f.year} max={4} onChange={(v) => set('year', v)} wide />
        </View>
      ),
      skippable: true,
      canNext: !dobTyped || !!dob,
    },
    {
      q: 'Your gender',
      body: (
        <View style={styles.grid2}>
          {GENDERS.map((g) => (
            <Choice key={g} label={g} active={f.gender === g} onPress={() => set('gender', g)} testID={`chip-gender-${g}`} />
          ))}
        </View>
      ),
      skippable: true,
    },
    {
      q: 'Where do you live?',
      hint: 'We use this to find hospitals near you.',
      body: (
        <View style={{ gap: space.md }}>
          <Field testID="input-city" label="City" placeholder="Pune" value={f.city} onChangeText={(v) => set('city', v)} />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Field testID="input-state" label="State" placeholder="Maharashtra" value={f.state} onChangeText={(v) => set('state', v)} />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                testID="input-pincode"
                label="Pincode"
                placeholder="411001"
                keyboardType="number-pad"
                maxLength={6}
                value={f.pincode}
                onChangeText={(v) => set('pincode', digits(v))}
              />
            </View>
          </View>
        </View>
      ),
      skippable: true,
    },
    {
      q: 'Preferred language',
      hint: 'The assistant will reply in this language.',
      body: (
        <View style={styles.wrap}>
          {LANGS.map((l) => (
            <Chip key={l} label={l} active={f.language === l} onPress={() => set('language', l)} testID={`chip-lang-${l}`} />
          ))}
        </View>
      ),
      skippable: true,
    },
    {
      q: 'Blood group',
      hint: 'Shown on your PulseLine card for emergencies.',
      body: (
        <View style={styles.grid4}>
          {BLOOD.map((b) => (
            <PressableScale
              key={b}
              testID={`button-blood-${b}`}
              onPress={() => set('bloodGroup', b)}
              style={[styles.blood, f.bloodGroup === b ? { backgroundColor: c.brand, borderColor: c.brand } : { backgroundColor: c.surface, borderColor: c.lineStrong }]}
            >
              <AppText variant="heading" style={{ color: f.bloodGroup === b ? '#fff' : c.ink }}>
                {b}
              </AppText>
            </PressableScale>
          ))}
        </View>
      ),
      skippable: true,
    },
    {
      q: 'Height and weight',
      body: (
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Field testID="input-height" label="Height (cm)" placeholder="165" keyboardType="number-pad" maxLength={3} value={f.heightCm} onChangeText={(v) => set('heightCm', digits(v))} />
          </View>
          <View style={{ flex: 1 }}>
            <Field testID="input-weight" label="Weight (kg)" placeholder="68" keyboardType="number-pad" maxLength={3} value={f.weightKg} onChangeText={(v) => set('weightKg', digits(v))} />
          </View>
        </View>
      ),
      skippable: true,
    },
    {
      q: 'Any ongoing conditions?',
      hint: 'Pick all that apply, or add your own.',
      body: <ChipAdder value={f.conditions} presets={CONDITIONS} onChange={(v) => set('conditions', v)} testID="condition" toggle={toggleIn} />,
      skippable: true,
    },
    {
      q: 'Any allergies?',
      body: (
        <View style={{ gap: space.lg }}>
          <View style={styles.grid2}>
            <Choice label="Yes" active={f.hasAllergies === true} onPress={() => set('hasAllergies', true)} testID="button-allergy-yes" />
            <Choice label="No" active={f.hasAllergies === false} onPress={() => set('hasAllergies', false)} testID="button-allergy-no" />
          </View>
          {f.hasAllergies ? <ChipAdder value={f.allergies} presets={ALLERGIES} onChange={(v) => set('allergies', v)} testID="allergy" toggle={toggleIn} /> : null}
        </View>
      ),
      canNext: f.hasAllergies !== null,
    },
    {
      q: 'Emergency contact',
      hint: 'Called when you raise an SOS.',
      body: (
        <View style={{ gap: space.md }}>
          <Field testID="input-emergency-name" label="Name" placeholder="Ananya Sharma" value={f.ecName} onChangeText={(v) => set('ecName', v)} />
          <Field testID="input-emergency-phone" label="Phone" placeholder="+91 98xxx xxxxx" keyboardType="phone-pad" value={f.ecPhone} onChangeText={(v) => set('ecPhone', v)} />
        </View>
      ),
      skippable: true,
    },
    {
      q: "You're all set",
      hint: 'Your PulseLine ID is ready. Show it at any hospital to share your history.',
      body: (
        <View style={styles.done}>
          <Illustration name="heart" size={170} />
          {profile.data?.pulseId ? (
            <View style={[styles.idBox, { backgroundColor: c.surface, borderColor: c.line }]}>
              <AppText variant="caption" color="ink3">
                PulseLine ID
              </AppText>
              <AppText variant="heading" style={{ letterSpacing: 1 }}>
                {profile.data.pulseId}
              </AppText>
            </View>
          ) : null}
        </View>
      ),
    },
  ];

  const s = screens[step]!;
  const last = step === TOTAL - 1;

  return (
    <View testID="screen-onboarding" style={[styles.fill, { backgroundColor: c.canvas }]}>
      <View style={[styles.top, { paddingTop: top + space.sm }]}>
        <PressableScale
          testID="button-back"
          onPress={back}
          disabled={step === 0}
          style={[styles.iconBtn, { opacity: step === 0 ? 0 : 1 }]}
          accessibilityLabel="Back"
        >
          <Feather name="arrow-left" size={20} color={c.ink} />
        </PressableScale>
        <View
          style={[styles.track, { backgroundColor: c.line }]}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 1, max: TOTAL, now: step + 1 }}
          testID="progress-onboarding"
        >
          <View style={[styles.bar, { backgroundColor: c.brand, width: `${((step + 1) / TOTAL) * 100}%` }]} />
        </View>
        {s.skippable ? (
          <PressableScale testID="button-skip" onPress={() => next(true)} disabled={save.isPending} style={styles.skip}>
            <AppText variant="label" color="ink3" weight="medium">
              Skip
            </AppText>
          </PressableScale>
        ) : (
          <View style={styles.skip} />
        )}
      </View>

      <KeyboardAwareScrollViewCompat
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: space.page, paddingTop: space.xl, paddingBottom: space.xl, gap: space.xl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={120}
      >
        <View style={{ gap: space.sm }}>
          <AppText variant="caption" color="ink3">
            Step {step + 1} of {TOTAL}
          </AppText>
          <AppText variant="display" testID="text-onboarding-question">
            {s.q}
          </AppText>
          {s.hint ? (
            <AppText variant="body" color="ink2">
              {s.hint}
            </AppText>
          ) : null}
        </View>
        {s.body}
        {step === 0 && dobTyped && !dob ? (
          <AppText variant="label" color="brandInk">
            Enter a real date, like 07 / 03 / 1990.
          </AppText>
        ) : null}
      </KeyboardAwareScrollViewCompat>

      <View style={{ paddingHorizontal: space.page, paddingBottom: bottom, gap: space.sm }}>
        {error ? (
          <AppText variant="label" color="brandInk" align="center">
            {error}
          </AppText>
        ) : null}
        <Button
          testID="button-next"
          label={last ? 'Open PulseLine' : 'Continue'}
          icon={last ? 'check' : 'arrow-right'}
          loading={save.isPending}
          disabled={s.canNext === false}
          onPress={() => next(false)}
        />
      </View>
    </View>
  );
}

function DateBox({
  label,
  placeholder,
  value,
  onChange,
  max,
  wide,
  testID,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  max: number;
  wide?: boolean;
  testID: string;
}) {
  const c = useColors();
  return (
    <View style={{ flex: wide ? 1.5 : 1, gap: 6 }}>
      <AppText variant="label" color="ink2">
        {label}
      </AppText>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={(v) => onChange(digits(v))}
        placeholder={placeholder}
        placeholderTextColor={c.ink3}
        keyboardType="number-pad"
        maxLength={max}
        style={[styles.dateInput, { backgroundColor: c.surface, borderColor: c.line, color: c.ink, fontFamily: fonts.semibold }]}
      />
    </View>
  );
}

function Choice({ label, active, onPress, testID }: { label: string; active: boolean; onPress: () => void; testID?: string }) {
  const c = useColors();
  return (
    <PressableScale
      testID={testID}
      onPress={onPress}
      accessibilityState={{ selected: active }}
      style={[styles.choice, active ? { backgroundColor: c.brandSoft, borderColor: c.brand } : { backgroundColor: c.surface, borderColor: c.lineStrong }]}
    >
      <AppText variant="bodyStrong" weight={active ? 'semibold' : 'medium'} style={{ color: active ? c.brandInk : c.ink }}>
        {label}
      </AppText>
    </PressableScale>
  );
}

function ChipAdder({
  value,
  presets,
  onChange,
  testID,
  toggle,
}: {
  value: string[];
  presets: string[];
  onChange: (v: string[]) => void;
  testID: string;
  toggle: (list: string[], v: string) => string[];
}) {
  const c = useColors();
  const [custom, setCustom] = useState('');
  const all = Array.from(new Set([...presets, ...value]));
  const add = () => {
    const v = custom.trim();
    if (!v) return;
    if (!value.includes(v)) onChange([...value, v]);
    setCustom('');
  };
  return (
    <View style={{ gap: space.lg }}>
      <View style={styles.wrap}>
        {all.map((x) => (
          <Chip key={x} label={x} active={value.includes(x)} onPress={() => onChange(toggle(value, x))} testID={`chip-${testID}-${x}`} />
        ))}
      </View>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Field testID={`input-${testID}-custom`} placeholder="Add another" value={custom} onChangeText={setCustom} onSubmitEditing={add} returnKeyType="done" />
        </View>
        <PressableScale testID={`button-${testID}-add`} onPress={add} style={[styles.add, { backgroundColor: c.night }]} accessibilityLabel="Add">
          <Feather name="plus" size={20} color="#fff" />
        </PressableScale>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: 3 },
  skip: { minWidth: 52, height: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'flex-end' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  grid4: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: { flexBasis: '48%', flexGrow: 1, height: 56, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  blood: { flexBasis: '22%', flexGrow: 1, height: 56, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  dateInput: { height: 54, borderRadius: radius.md, borderWidth: 1, textAlign: 'center', fontSize: 20 },
  done: { alignItems: 'center', gap: space.lg, paddingTop: space.lg },
  idBox: { alignItems: 'center', gap: 2, paddingVertical: space.md, paddingHorizontal: space.xl, borderRadius: radius.lg, borderWidth: 1 },
  add: { width: 54, height: 54, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
