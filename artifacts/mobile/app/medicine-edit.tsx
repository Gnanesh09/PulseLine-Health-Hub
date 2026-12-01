/** Add a medicine, or change one: dose, times, notes, still taking it, or delete. */
import React, { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetPatientHomeQueryKey,
  getListMedicationsQueryKey,
  getListScheduleQueryKey,
  useCreateMedication,
  useDeleteMedication,
  useListMedications,
  useUpdateMedication,
} from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { AppText, Button, Card, Chip, Field, SheetHeader, SkeletonList, useBottomInset, useTopInset } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { confirm } from '@/lib/confirm';
import { clock } from '@/lib/format';
import { space } from '@/constants/layout';

const FREQ = ['Once a day', 'Twice a day', 'Three times a day', 'When needed'];
const SLOTS = ['07:00', '08:00', '09:00', '13:00', '14:00', '18:00', '20:00', '21:00', '22:00'];

export default function MedicineEdit() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const mid = id ? Number(id) : null;
  const meds = useListMedications({ query: { enabled: mid != null } });
  const existing = mid != null ? meds.data?.find((m) => m.id === mid) : undefined;

  const [name, setName] = useState('');
  const [dosage, setDosage] = useState('');
  const [frequency, setFrequency] = useState('');
  const [times, setTimes] = useState<string[]>([]);
  const [instructions, setInstructions] = useState('');
  const [prescribedBy, setPrescribedBy] = useState('');
  const [active, setActive] = useState(true);

  useEffect(() => {
    if (!existing) return;
    setName(existing.name);
    setDosage(existing.dosage ?? '');
    setFrequency(existing.frequency ?? '');
    setTimes(existing.times);
    setInstructions(existing.instructions ?? '');
    setPrescribedBy(existing.prescribedBy ?? '');
    setActive(existing.active);
  }, [existing]);

  const done = () => {
    haptic.success();
    qc.invalidateQueries({ queryKey: getListMedicationsQueryKey() });
    qc.invalidateQueries({ queryKey: getListScheduleQueryKey() });
    qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
    router.back();
  };
  const create = useCreateMedication({ mutation: { onSuccess: done, onError: () => haptic.error() } });
  const update = useUpdateMedication({ mutation: { onSuccess: done, onError: () => haptic.error() } });
  const del = useDeleteMedication({ mutation: { onSuccess: done, onError: () => haptic.error() } });
  const error = create.error ?? update.error ?? del.error;
  const pending = create.isPending || update.isPending;

  const toggleTime = (t: string) => setTimes((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t].sort()));

  const save = () => {
    const common = {
      ...(dosage.trim() ? { dosage: dosage.trim() } : {}),
      ...(frequency ? { frequency } : {}),
      times,
      ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
    };
    if (mid != null) update.mutate({ id: mid, data: { ...common, active } });
    else create.mutate({ data: { name: name.trim(), ...common, ...(prescribedBy.trim() ? { prescribedBy: prescribedBy.trim() } : {}) } });
  };

  const loading = mid != null && meds.isLoading;

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.canvas }}
      contentContainerStyle={{ paddingTop: top + space.sm, paddingBottom: bottom, paddingHorizontal: space.page, gap: space.lg }}
      keyboardShouldPersistTaps="handled"
      bottomOffset={40}
    >
      <SheetHeader title={mid != null ? 'Edit medicine' : 'Add medicine'} mode="close" />
      {loading ? (
        <SkeletonList count={4} media={false} />
      ) : (
        <>
          {mid != null ? (
            <Card style={{ gap: 2 }}>
              <AppText variant="heading">{name}</AppText>
              {prescribedBy ? (
                <AppText variant="caption" color="ink3">
                  From {prescribedBy}
                </AppText>
              ) : null}
            </Card>
          ) : (
            <>
              <Field testID="input-med-name" label="Medicine name" icon="droplet" value={name} onChangeText={setName} placeholder="e.g. Metformin" />
              <Field testID="input-med-doctor" label="Prescribed by (optional)" icon="user" value={prescribedBy} onChangeText={setPrescribedBy} placeholder="e.g. Dr. Rao" />
            </>
          )}
          <Field testID="input-med-dosage" label="Dose" icon="hash" value={dosage} onChangeText={setDosage} placeholder="e.g. 500 mg" />
          <View style={{ gap: space.sm }}>
            <AppText variant="label" color="ink2">
              How often
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {FREQ.map((f) => (
                <Chip key={f} label={f} active={frequency === f} onPress={() => setFrequency(frequency === f ? '' : f)} testID={`chip-freq-${f}`} />
              ))}
            </View>
          </View>
          <View style={{ gap: space.sm }}>
            <AppText variant="label" color="ink2">
              Reminder times
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {Array.from(new Set([...SLOTS, ...times]))
                .sort()
                .map((t) => (
                  <Chip key={t} label={clock(t)} active={times.includes(t)} onPress={() => toggleTime(t)} testID={`chip-med-time-${t}`} />
                ))}
            </View>
          </View>
          <Field testID="input-med-instructions" label="Notes" icon="file-text" value={instructions} onChangeText={setInstructions} placeholder="e.g. after food" />
          {mid != null ? (
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <View style={{ flex: 1 }}>
                <AppText variant="bodyStrong">Still taking this</AppText>
                <AppText variant="caption" color="ink3">
                  Turn off when you finish the course. Reminders stop.
                </AppText>
              </View>
              <Switch testID="switch-med-active" value={active} onValueChange={setActive} trackColor={{ true: c.ok, false: c.lineStrong }} thumbColor="#fff" />
            </Card>
          ) : null}
          {error ? (
            <AppText variant="label" color="brandInk">
              {errorMessage(error)}
            </AppText>
          ) : null}
          <Button testID="button-save-med" label={mid != null ? 'Save' : 'Add medicine'} loading={pending} disabled={mid == null && !name.trim()} onPress={save} />
          {mid != null ? (
            <Button
              testID="button-delete-med"
              label="Delete medicine"
              icon="trash-2"
              variant="outline"
              loading={del.isPending}
              onPress={async () => {
                if (await confirm(`Delete ${name}?`, 'Its reminders will be removed too.')) del.mutate({ id: mid });
              }}
            />
          ) : null}
        </>
      )}
    </KeyboardAwareScrollViewCompat>
  );
}
