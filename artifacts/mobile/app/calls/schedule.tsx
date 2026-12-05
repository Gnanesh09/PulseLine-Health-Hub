/** Schedule a call: PulseLine Care rings your phone at the chosen time. */
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { getListPhoneCallsQueryKey, useCreatePhoneCall, useGetCallSetup } from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { AppText, Button, Chip, Field, SheetHeader, useBottomInset, useTopInset } from '@/components/ui';
import { CALL_LANGS } from '@/components/calls/CallsKit';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { clock, formatDateTime, relativeDay } from '@/lib/format';
import { space } from '@/constants/layout';

const TIMES = ['08:00', '10:00', '13:00', '17:00', '19:00', '21:00'];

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

export default function ScheduleCallScreen() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const qc = useQueryClient();
  const setup = useGetCallSetup();
  const days = useMemo(() => [0, 1, 2, 3].map((n) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + n);
    return d;
  }), []);
  const [day, setDay] = useState(0);
  const [at, setAt] = useState(() => {
    const d = new Date(Date.now() + 60 * 60_000);
    return `${String(d.getHours()).padStart(2, '0')}:${d.getMinutes() < 30 ? '30' : '00'}`;
  });
  const [purpose, setPurpose] = useState('');
  const [lang, setLang] = useState<string | null>(null);
  const language = lang ?? setup.data?.language ?? 'en';
  const parsed = parseTime(at);
  const when = useMemo(() => {
    if (!parsed) return null;
    const d = new Date(days[day]!);
    d.setHours(parsed[0], parsed[1], 0, 0);
    return d;
  }, [parsed, day, days]);
  const tooSoon = !!when && when.getTime() - Date.now() < 3 * 60_000;

  const create = useCreatePhoneCall({
    mutation: {
      onSuccess: () => {
        haptic.success();
        qc.invalidateQueries({ queryKey: getListPhoneCallsQueryKey() });
        router.back();
      },
      onError: () => haptic.error(),
    },
  });

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.canvas }}
      contentContainerStyle={{ paddingTop: top + space.sm, paddingBottom: bottom, paddingHorizontal: space.page, gap: space.lg }}
      keyboardShouldPersistTaps="handled"
      bottomOffset={40}
    >
      <SheetHeader title="Schedule a call" subtitle={when ? formatDateTime(when) : undefined} mode="close" />
      <View style={{ gap: space.sm }}>
        <AppText variant="label" color="ink2">
          Day
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {days.map((d, i) => (
            <Chip key={i} label={relativeDay(d)} active={day === i} onPress={() => setDay(i)} testID={`chip-day-${i}`} />
          ))}
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        <Field
          testID="input-call-time"
          label="Time"
          icon="clock"
          value={at}
          onChangeText={setAt}
          placeholder="e.g. 19:30 or 7:30 pm"
          error={at.trim() && !parsed ? 'Use a time like 19:30 or 7:30 pm' : tooSoon ? 'Pick a time at least 3 minutes from now' : null}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {TIMES.map((t) => (
            <Chip key={t} label={clock(t)} active={at === t} onPress={() => setAt(t)} testID={`chip-time-${t}`} />
          ))}
        </View>
      </View>
      <Field testID="input-call-purpose" label="What should it be about? (optional)" icon="message-square" value={purpose} onChangeText={setPurpose} placeholder="e.g. check I took my evening medicines" maxLength={300} />
      <View style={{ gap: space.sm }}>
        <AppText variant="label" color="ink2">
          Language
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {CALL_LANGS.map((l) => (
            <Chip key={l.code} label={l.label} active={language === l.code} onPress={() => setLang(l.code)} testID={`chip-lang-${l.code}`} />
          ))}
        </View>
      </View>
      {create.isError ? (
        <AppText testID="text-schedule-error" variant="label" color="brandInk">
          {errorMessage(create.error, 'Could not schedule the call. Please try again.')}
        </AppText>
      ) : null}
      <Button
        testID="button-confirm-schedule"
        label="Schedule call"
        icon="calendar"
        loading={create.isPending}
        disabled={!when || tooSoon}
        onPress={() => when && create.mutate({ data: { scheduledAt: when.toISOString(), purpose: purpose.trim() || undefined, language } })}
      />
    </KeyboardAwareScrollViewCompat>
  );
}
