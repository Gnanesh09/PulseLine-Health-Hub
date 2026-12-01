/**
 * Pulse tab: your health journey on one line. A summary at the top, filters
 * by year and by type, then every event grouped by month. Tap an event for
 * the full details.
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useGetTimeline, type TimelineEvent } from '@workspace/api-client-react';
import { AppText, Chip, EmptyState, ErrorState, PressableScale, Screen, Skeleton, SkeletonList } from '@/components/ui';
import { EventSheet, JourneyEvent, JourneySummary } from '@/components/timeline/Journey';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { timelineFilters } from '@/constants/meta';
import { radius, space } from '@/constants/layout';

export default function TimelineScreen() {
  const c = useColors();
  const [year, setYear] = useState<number | undefined>(undefined);
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState<TimelineEvent | null>(null);
  const q = useGetTimeline(year ? { year } : undefined);
  const years = q.data?.years ?? [];

  const all = useMemo(() => (q.data?.months ?? []).flatMap((m) => m.events), [q.data]);
  const since = useMemo(() => {
    const signup = all.find((e) => e.kind === 'signup');
    if (signup) return signup.occurredAt;
    return all.length ? all[all.length - 1]!.occurredAt : null;
  }, [all]);

  const kinds = timelineFilters.find((f) => f.key === filter)?.kinds ?? [];
  const months = useMemo(
    () =>
      (q.data?.months ?? [])
        .map((m) => ({ ...m, events: kinds.length ? m.events.filter((e) => kinds.includes(e.kind)) : m.events }))
        .filter((m) => m.events.length),
    [q.data, kinds],
  );
  // Only offer filters that have something in them.
  const filters = timelineFilters.filter((f) => !f.kinds.length || all.some((e) => f.kinds.includes(e.kind)));

  return (
    <Screen
      testID="screen-timeline"
      title="Pulse Line"
      subtitle="Your health journey, in order"
      right={
        <PressableScale testID="button-timeline-call" onPress={() => router.push('/voice')} style={[styles.callBtn, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Feather name="phone" size={18} color={c.ink} />
        </PressableScale>
      }
      onRefresh={() => q.refetch()}
      refreshing={q.isRefetching}
    >
      {q.isLoading ? (
        <View style={{ gap: space.lg }}>
          <Skeleton height={132} radius={radius.lg} />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Skeleton width={60} height={38} radius={19} />
            <Skeleton width={110} height={38} radius={19} />
            <Skeleton width={80} height={38} radius={19} />
          </View>
          <Skeleton width={120} height={18} />
          <SkeletonList count={5} />
        </View>
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : !all.length ? (
        <EmptyState art="heart" title="Your line starts here" body="Upload a report or visit a hospital and it will appear on your Pulse Line." />
      ) : (
        <>
          <JourneySummary events={all} since={since} />

          <View style={{ gap: space.sm }}>
            {years.length > 1 ? (
              <ChipRow>
                <Chip label="All years" active={!year} onPress={() => setYear(undefined)} testID="chip-year-all" />
                {years.map((y) => (
                  <Chip key={y} label={String(y)} active={year === y} onPress={() => setYear(y)} testID={`chip-year-${y}`} />
                ))}
              </ChipRow>
            ) : null}
            {filters.length > 2 ? (
              <ChipRow>
                {filters.map((f) => (
                  <Chip key={f.key} label={f.label} active={filter === f.key} onPress={() => setFilter(f.key)} testID={`chip-filter-${f.key}`} />
                ))}
              </ChipRow>
            ) : null}
          </View>

          {months.length === 0 ? (
            <View style={[styles.none, { backgroundColor: c.surface, borderColor: c.line }]}>
              <AppText variant="bodyStrong">Nothing here yet</AppText>
              <AppText variant="label" color="ink3" align="center">
                No events of this type{year ? ` in ${year}` : ''}.
              </AppText>
            </View>
          ) : (
            months.map((m) => (
              <View key={m.month} style={{ gap: space.md }} testID={`month-${m.month}`}>
                <View style={styles.monthHead}>
                  <AppText variant="heading">{m.label}</AppText>
                  <View style={[styles.count, { backgroundColor: c.subtle }]}>
                    <AppText variant="caption" weight="semibold" color="ink2">
                      {m.events.length} {m.events.length === 1 ? 'event' : 'events'}
                    </AppText>
                  </View>
                </View>
                <View>
                  {m.events.map((e, i) => (
                    <JourneyEvent key={e.id} event={e} first={i === 0} last={i === m.events.length - 1} onPress={() => setOpen(e)} />
                  ))}
                </View>
              </View>
            ))
          )}
        </>
      )}

      <EventSheet event={open} onClose={() => setOpen(null)} />
    </Screen>
  );
}

function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.page }} style={{ marginHorizontal: -space.page }}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  callBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  monthHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.sm },
  count: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  none: { alignItems: 'center', gap: 4, padding: space.xl, borderRadius: radius.lg, borderWidth: 1 },
});
