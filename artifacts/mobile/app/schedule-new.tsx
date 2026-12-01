/** Add something to your plan: a medicine, visit, test, task or activity. */
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { getGetPatientHomeQueryKey, getListScheduleQueryKey, useCreateScheduleItem, type ScheduleKind } from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { AppText, Button, Chip, Field, SheetHeader, useBottomInset, useTopInset } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { clock, relativeDay } from '@/lib/format';
import { scheduleKind } from '@/constants/meta';
import { space } from '@/constants/layout';

const KINDS: ScheduleKind[] = ['medication', 'appointment', 'test', 'task', 'activity'];
const TIMES = ['08:00', '09:00', '13:00', '17:00', '20:00', '21:00'];
const PLACEHOLDER: Record<string, string> = {
  medication: 'e.g. Metformin 500 mg',
  appointment: 'e.g. Dr. Rao follow-up',
  test: 'e.g. Fasting sugar test',
  task: 'e.g. Refill BP tablets',
  activity: 'e.g. 20 minute walk',
};

function parseTime(s: string): [number, number] | null {
  const m = /^(\d{1,2})[:.](\d{2})\s*(am|pm)?$/i.exec(s.trim());
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const ap = m[3]?.toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return [h, min];
}

export default function NewScheduleItem() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ date?: string }>();
  const day = useMemo(() => (params.date ? new Date(params.date) : new Date()), [params.date]);

  const [kind, setKind] = useState<ScheduleKind>('medication');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [at, setAt] = useState(() => {
    const d = new Date(Date.now() + 3600_000);
    return `${String(d.getHours()).padStart(2, '0')}:00`;
  });
  const parsed = parseTime(at);

  const create = useCreateScheduleItem({
    mutation: {
      onSuccess: () => {
        haptic.success();
        qc.invalidateQueries({ queryKey: getListScheduleQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
        router.back();
      },
      onError: () => haptic.error(),
    },
  });

  const submit = () => {
    if (!parsed || !title.trim()) return;
    const due = new Date(day);
    due.setHours(parsed[0], parsed[1], 0, 0);
    create.mutate({ data: { kind, title: title.trim(), ...(detail.trim() ? { detail: detail.trim() } : {}), dueAt: due.toISOString() } });
  };

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.canvas }}
      contentContainerStyle={{ paddingTop: top + space.sm, paddingBottom: bottom, paddingHorizontal: space.page, gap: space.lg }}
      keyboardShouldPersistTaps="handled"
      bottomOffset={40}
    >
      <SheetHeader title="Add to plan" subtitle={relativeDay(day)} mode="close" />
      <View style={{ gap: space.sm }}>
        <AppText variant="label" color="ink2">
          What is it
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {KINDS.map((k) => (
            <Chip key={k} label={scheduleKind[k]?.label ?? k} active={kind === k} onPress={() => setKind(k)} testID={`chip-kind-${k}`} />
          ))}
        </View>
      </View>
      <Field testID="input-schedule-title" label="Title" icon="edit-3" value={title} onChangeText={setTitle} placeholder={PLACEHOLDER[kind]} />
      <View style={{ gap: space.sm }}>
        <Field
          testID="input-schedule-time"
          label="Time"
          icon="clock"
          value={at}
          onChangeText={setAt}
          placeholder="e.g. 21:00 or 9:00 pm"
          error={at.trim() && !parsed ? 'Use a time like 21:00 or 9:00 pm' : null}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {TIMES.map((t) => (
            <Chip key={t} label={clock(t)} active={at === t} onPress={() => setAt(t)} testID={`chip-time-${t}`} />
          ))}
        </View>
      </View>
      <Field testID="input-schedule-detail" label="Note (optional)" icon="file-text" value={detail} onChangeText={setDetail} placeholder="e.g. after food" />
      {create.isError ? (
        <AppText variant="label" color="brandInk">
          {errorMessage(create.error, 'Could not add this. Please try again.')}
        </AppText>
      ) : null}
      <Button testID="button-save-schedule" label="Add" icon="plus" loading={create.isPending} disabled={!title.trim() || !parsed} onPress={submit} />
    </KeyboardAwareScrollViewCompat>
  );
}
