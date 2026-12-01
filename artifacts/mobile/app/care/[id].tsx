/** Book a visit at one hospital: pick a day, pick a time, add a reason. */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { getListMyAppointmentsQueryKey, getGetPatientHomeQueryKey, useGetHospitalSlots, useRequestAppointment } from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { AppText, Button, EmptyState, ErrorState, Field, Illustration, PressableScale, SheetHeader, Skeleton, useBottomInset, useTopInset } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { relativeDay, time, weekdayShort } from '@/lib/format';
import { radius, shadow, space } from '@/constants/layout';

export default function BookVisit() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const qc = useQueryClient();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const slots = useGetHospitalSlots(Number(id));
  const [dayIdx, setDayIdx] = useState(0);
  const [slot, setSlot] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState(false);

  const days = (slots.data?.days ?? []).filter((d) => d.slots.some((s) => s.available));
  const day = days[dayIdx];

  useEffect(() => setSlot(null), [dayIdx]);

  const request = useRequestAppointment({
    mutation: {
      onSuccess: () => {
        haptic.success();
        qc.invalidateQueries({ queryKey: getListMyAppointmentsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
        setBooked(true);
      },
      onError: (e) => {
        haptic.error();
        setError(errorMessage(e, 'Could not book this slot. Please pick another.'));
        slots.refetch();
      },
    },
  });

  const hospitalName = slots.data?.organizationName ?? name ?? 'Hospital';

  if (booked && slot) {
    return (
      <View style={[styles.done, { backgroundColor: c.canvas, paddingTop: top, paddingBottom: bottom }]}>
        <Animated.View entering={ZoomIn.springify()}>
          <Illustration name="calendar" size={170} />
        </Animated.View>
        <Animated.View entering={FadeIn.delay(200)} style={{ alignItems: 'center', gap: space.sm }}>
          <AppText variant="title" align="center">
            Request sent
          </AppText>
          <AppText variant="body" color="ink2" align="center">
            {hospitalName} will confirm your visit on {relativeDay(slot).toLowerCase()} at {time(slot)}. You will see it on the Care tab.
          </AppText>
        </Animated.View>
        <Button label="Done" onPress={() => router.back()} style={{ alignSelf: 'stretch' }} />
      </View>
    );
  }

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.canvas }}
      contentContainerStyle={{ paddingTop: top + space.sm, paddingBottom: bottom, paddingHorizontal: space.page, gap: space.xl }}
      keyboardShouldPersistTaps="handled"
    >
      <SheetHeader title="Book a visit" subtitle={hospitalName} />

      {slots.isLoading ? (
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} width={72} height={84} radius={radius.lg} />
            ))}
          </View>
          <Skeleton height={160} radius={radius.lg} />
        </View>
      ) : slots.isError ? (
        <ErrorState message={errorMessage(slots.error)} onRetry={() => slots.refetch()} />
      ) : !days.length ? (
        <EmptyState art="calendar" title="No open slots" body="This hospital has no free times this week. Try calling them." />
      ) : (
        <>
          <View style={{ gap: space.sm }}>
            <AppText variant="heading">Day</AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.page }} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.page }}>
              {days.map((d, i) => {
                const date = new Date(`${d.date}T00:00:00`);
                const active = i === dayIdx;
                return (
                  <PressableScale
                    key={d.date}
                    testID={`slot-day-${i}`}
                    onPress={() => setDayIdx(i)}
                    style={[styles.day, active ? [{ backgroundColor: c.night }, shadow.float] : { backgroundColor: c.surface }]}
                  >
                    <AppText variant="caption" style={{ color: active ? 'rgba(255,255,255,0.7)' : c.ink3 }}>
                      {weekdayShort(date)}
                    </AppText>
                    <AppText variant="title" style={{ color: active ? '#fff' : c.ink }}>
                      {date.getDate()}
                    </AppText>
                    <AppText variant="caption" style={{ color: active ? c.sun : c.ink3 }}>
                      {d.slots.filter((s) => s.available).length} free
                    </AppText>
                  </PressableScale>
                );
              })}
            </ScrollView>
          </View>

          <View style={{ gap: space.sm }}>
            <AppText variant="heading">Time</AppText>
            <View style={styles.grid}>
              {day?.slots.map((s) => {
                const active = slot === s.startsAt;
                return (
                  <PressableScale
                    key={s.startsAt}
                    testID={`slot-${s.startsAt}`}
                    disabled={!s.available}
                    onPress={() => setSlot(s.startsAt)}
                    style={[
                      styles.time,
                      active ? { backgroundColor: c.brand, borderColor: c.brand } : { backgroundColor: c.surface, borderColor: c.line },
                      !s.available && { opacity: 0.35 },
                    ]}
                  >
                    <AppText variant="label" weight="semibold" style={{ color: active ? '#fff' : c.ink, textDecorationLine: s.available ? 'none' : 'line-through' }}>
                      {time(s.startsAt)}
                    </AppText>
                  </PressableScale>
                );
              })}
            </View>
          </View>

          <Field testID="input-reason" label="Reason (optional)" icon="edit-3" value={reason} onChangeText={setReason} placeholder="e.g. Follow-up for BP" />

          {error ? (
            <AppText variant="label" color="brandInk">
              {error}
            </AppText>
          ) : null}

          <Button
            testID="button-book"
            label={slot ? `Request ${time(slot)}, ${relativeDay(slot).toLowerCase()}` : 'Pick a time'}
            disabled={!slot}
            loading={request.isPending}
            onPress={() => {
              if (!slot) return;
              setError(null);
              request.mutate({ data: { organizationId: Number(id), startsAt: slot, ...(reason.trim() ? { reason: reason.trim() } : {}) } });
            }}
          />
        </>
      )}
    </KeyboardAwareScrollViewCompat>
  );
}

const styles = StyleSheet.create({
  day: { width: 74, paddingVertical: 12, borderRadius: radius.lg, alignItems: 'center', gap: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  time: { width: '31.5%', height: 46, borderRadius: radius.md, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  done: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xl, paddingHorizontal: space.page },
});
