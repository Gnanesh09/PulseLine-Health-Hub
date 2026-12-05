/** Phone calls: call my phone now or later, open calls, and past calls with transcripts. */
import React from 'react';
import { View } from 'react-native';
import { AppText, Card, EmptyState, ErrorState, FadeIn, Screen, SectionHeader, SheetHeader, SkeletonList } from '@/components/ui';
import { CallRow, OPEN_PHASES, PhoneCallPanel, usePhoneCalls } from '@/components/calls/CallsKit';
import { errorMessage } from '@/lib/api';
import { space } from '@/constants/layout';

export default function CallsScreen() {
  const calls = usePhoneCalls();
  const past = (calls.data ?? []).filter((x) => !OPEN_PHASES.includes(x.phase) && x.phase !== 'scheduled');
  return (
    <Screen
      testID="screen-calls"
      withTabBar={false}
      header={<SheetHeader title="Phone calls" mode="close" />}
      onRefresh={() => calls.refetch()}
      refreshing={calls.isRefetching}
    >
      <AppText variant="label" color="ink3">
        PulseLine Care calls your real phone. Summaries, transcripts and recordings are kept here.
      </AppText>
      <FadeIn>
        <PhoneCallPanel showHistoryLink={false} />
      </FadeIn>
      <FadeIn index={1} style={{ gap: space.sm }}>
        <SectionHeader title="History" />
        {calls.isLoading ? (
          <SkeletonList count={3} />
        ) : calls.isError ? (
          <ErrorState message={errorMessage(calls.error)} onRetry={() => calls.refetch()} />
        ) : past.length === 0 ? (
          <EmptyState art="ai" title="No calls yet" body="When PulseLine Care calls you, the summary, transcript and recording show up here." />
        ) : (
          <Card testID="list-calls" style={{ paddingVertical: space.xs }}>
            {past.map((x, i) => (
              <CallRow key={x.id} call={x} last={i === past.length - 1} />
            ))}
          </Card>
        )}
      </FadeIn>
      <View />
    </Screen>
  );
}
