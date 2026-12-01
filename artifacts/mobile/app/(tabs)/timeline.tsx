/** Pulse tab: the full health timeline, grouped by month, with a year filter. */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useGetTimeline } from '@workspace/api-client-react';
import { AppText, Card, Chip, EmptyState, ErrorState, FadeIn, Screen, Skeleton, SkeletonList } from '@/components/ui';
import { EventRow } from '@/components/timeline/EventRow';
import { errorMessage } from '@/lib/api';
import { space } from '@/constants/layout';

export default function TimelineScreen() {
  const [year, setYear] = useState<number | undefined>(undefined);
  const q = useGetTimeline(year ? { year } : undefined);
  const years = q.data?.years ?? [];

  return (
    <Screen testID="screen-timeline" title="Pulse Line" subtitle="Your health, in order" onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {years.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }} style={{ marginHorizontal: -space.page }}>
          <View style={{ width: space.page - space.sm }} />
          <Chip label="All" active={!year} onPress={() => setYear(undefined)} testID="chip-year-all" />
          {years.map((y) => (
            <Chip key={y} label={String(y)} active={year === y} onPress={() => setYear(y)} testID={`chip-year-${y}`} />
          ))}
          <View style={{ width: space.page - space.sm }} />
        </ScrollView>
      ) : null}

      {q.isLoading ? (
        <View style={{ gap: space.md }}>
          <Skeleton width={120} height={16} />
          <SkeletonList count={5} />
        </View>
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : !q.data?.months.length ? (
        <EmptyState art="heart" title="Your line starts here" body="Upload a report or visit a hospital and it will appear on your Pulse Line." />
      ) : (
        q.data.months.map((m, mi) => (
          <FadeIn key={m.month} index={mi} style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <AppText variant="heading">{m.label}</AppText>
              <AppText variant="caption" color="ink3">
                {m.events.length} {m.events.length === 1 ? 'event' : 'events'}
              </AppText>
            </View>
            <Card style={{ paddingVertical: space.sm }}>
              {m.events.map((e, i) => (
                <EventRow key={e.id} event={e} last={i === m.events.length - 1} />
              ))}
            </Card>
          </FadeIn>
        ))
      )}
    </Screen>
  );
}
