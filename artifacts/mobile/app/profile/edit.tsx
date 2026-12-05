/** Edit the basics doctors need most. */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { getGetMyProfileQueryKey, getGetPatientHomeQueryKey, getGetPulseCardQueryKey, useGetMyProfile, useUpdateMyProfile } from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { LocationPicker, emptyLocation, fromProfile, homeLocationPayload, type PickedLocation } from '@/components/location/LocationPicker';
import { AppText, Button, Chip, Field, SheetHeader, SkeletonList, useBottomInset, useTopInset } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { space } from '@/constants/layout';

const BLOOD = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];
const GENDER = ['female', 'male', 'other'];
const LANGS = ['English', 'Hindi', 'Bengali', 'Telugu', 'Marathi', 'Tamil', 'Urdu', 'Gujarati', 'Kannada', 'Malayalam', 'Odia', 'Punjabi', 'Assamese', 'Nepali', 'Sindhi', 'Konkani', 'Maithili', 'Dogri', 'Bodo', 'Sanskrit', 'Kashmiri', 'Manipuri', 'Santali'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const num = (s: string) => (s.trim() && !Number.isNaN(Number(s)) ? Number(s) : undefined);
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

export default function EditProfile() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const qc = useQueryClient();
  const profile = useGetMyProfile();
  const [f, setF] = useState({ name: '', phone: '', dob: '', language: '', height: '', weight: '', bloodGroup: '', gender: '', conditions: '', allergies: '', ecName: '', ecPhone: '' });
  const [home, setHome] = useState<PickedLocation>(emptyLocation);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    const p = profile.data;
    if (!p) return;
    setF({
      name: p.name,
      phone: p.phone ?? '',
      dob: p.dateOfBirth ?? '',
      language: p.language ?? '',
      height: p.heightCm != null ? String(p.heightCm) : '',
      weight: p.weightKg != null ? String(p.weightKg) : '',
      bloodGroup: p.bloodGroup ?? '',
      gender: p.gender ?? '',
      conditions: p.conditions.join(', '),
      allergies: p.allergies.join(', '),
      ecName: p.emergencyContactName ?? '',
      ecPhone: p.emergencyContactPhone ?? '',
    });
    setHome(fromProfile(p));
  }, [profile.data]);

  const save = useUpdateMyProfile({
    mutation: {
      onSuccess: () => {
        haptic.success();
        qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPulseCardQueryKey() });
        router.back();
      },
      onError: () => haptic.error(),
    },
  });

  const submit = () => {
    const allergies = list(f.allergies);
    save.mutate({
      data: {
        name: f.name.trim(),
        ...(f.phone.trim() ? { phone: f.phone.trim() } : {}),
        ...(f.dob.trim() ? { dateOfBirth: f.dob.trim() } : {}),
        ...(home.city.trim() ? { city: home.city.trim() } : {}),
        ...(home.state.trim() ? { state: home.state.trim() } : {}),
        ...(home.pincode.trim() ? { pincode: home.pincode.trim() } : {}),
        ...(homeLocationPayload(home) ? { homeLocation: homeLocationPayload(home) } : {}),
        ...(f.language ? { language: f.language } : {}),
        ...(num(f.height) != null ? { heightCm: num(f.height) } : {}),
        ...(num(f.weight) != null ? { weightKg: num(f.weight) } : {}),
        ...(f.bloodGroup ? { bloodGroup: f.bloodGroup } : {}),
        ...(f.gender ? { gender: f.gender } : {}),
        conditions: list(f.conditions),
        allergies,
        hasAllergies: allergies.length > 0,
        ...(f.ecName.trim() ? { emergencyContactName: f.ecName.trim() } : {}),
        ...(f.ecPhone.trim() ? { emergencyContactPhone: f.ecPhone.trim() } : {}),
      },
    });
  };

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.canvas }}
      contentContainerStyle={{ paddingTop: top + space.sm, paddingBottom: bottom, paddingHorizontal: space.page, gap: space.lg }}
      keyboardShouldPersistTaps="handled"
      bottomOffset={40}
    >
      <SheetHeader title="Edit profile" mode="close" />
      {profile.isLoading ? (
        <SkeletonList count={5} media={false} />
      ) : (
        <>
          <Field testID="input-name" label="Full name" icon="user" value={f.name} onChangeText={set('name')} />
          <Field testID="input-phone" label="Phone" icon="phone" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
          <Field
            testID="input-dob"
            label="Date of birth"
            icon="calendar"
            value={f.dob}
            onChangeText={set('dob')}
            placeholder="YYYY-MM-DD"
            error={f.dob.trim() && !DATE.test(f.dob.trim()) ? 'Use the format 1980-05-21' : null}
          />
          <View style={{ gap: space.sm }}>
            <AppText variant="heading">Home location</AppText>
            <LocationPicker value={home} onChange={setHome} />
          </View>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <Field testID="input-height" label="Height (cm)" value={f.height} onChangeText={set('height')} keyboardType="decimal-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <Field testID="input-weight" label="Weight (kg)" value={f.weight} onChangeText={set('weight')} keyboardType="decimal-pad" />
            </View>
          </View>
          <View style={{ gap: space.sm }}>
            <AppText variant="label" color="ink2">
              Language
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {LANGS.map((l) => (
                <Chip key={l} label={l} active={f.language === l} onPress={() => set('language')(f.language === l ? '' : l)} testID={`chip-lang-${l}`} />
              ))}
            </View>
          </View>

          <View style={{ gap: space.sm }}>
            <AppText variant="label" color="ink2">
              Blood group
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {BLOOD.map((b) => (
                <Chip key={b} label={b} active={f.bloodGroup === b} onPress={() => set('bloodGroup')(f.bloodGroup === b ? '' : b)} testID={`chip-blood-${b}`} />
              ))}
            </View>
          </View>
          <View style={{ gap: space.sm }}>
            <AppText variant="label" color="ink2">
              Gender
            </AppText>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {GENDER.map((g) => (
                <Chip key={g} label={g[0]!.toUpperCase() + g.slice(1)} active={f.gender === g} onPress={() => set('gender')(g)} testID={`chip-gender-${g}`} />
              ))}
            </View>
          </View>

          <Field testID="input-conditions" label="Conditions (comma separated)" icon="clipboard" value={f.conditions} onChangeText={set('conditions')} placeholder="e.g. Diabetes, Asthma" />
          <Field testID="input-allergies" label="Allergies (comma separated)" icon="alert-circle" value={f.allergies} onChangeText={set('allergies')} placeholder="e.g. Penicillin" />
          <Field testID="input-ec-name" label="Emergency contact name" icon="heart" value={f.ecName} onChangeText={set('ecName')} />
          <Field testID="input-ec-phone" label="Emergency contact phone" icon="phone-call" value={f.ecPhone} onChangeText={set('ecPhone')} keyboardType="phone-pad" />

          {save.isError ? (
            <AppText variant="label" color="brandInk">
              {errorMessage(save.error)}
            </AppText>
          ) : null}
          <Button testID="button-save-profile" label="Save" loading={save.isPending} disabled={f.name.trim().length < 2 || (!!f.dob.trim() && !DATE.test(f.dob.trim()))} onPress={submit} />
        </>
      )}
    </KeyboardAwareScrollViewCompat>
  );
}
