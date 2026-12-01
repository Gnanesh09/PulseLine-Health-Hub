/** Nudges: small questions and reminders from the care agents. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { getGetPatientHomeQueryKey, getListNudgesQueryKey, useListNudges, useRespondToNudge, type Nudge } from '@workspace/api-client-react';
import { AppText, Button, Card, Chip, EmptyState, ErrorState, FadeIn, Pill, Screen, SheetHeader, SkeletonList } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { relativeDay } from '@/lib/format';
import { space } from '@/constants/layout';

export default function NudgesScreen() {
  const q = useListNudges();
  const open = (q.data ?? []).filter((n) => n.status === 'open');

  return (
    <Screen testID="screen-nudges" withTabBar={false} header={<SheetHeader title="For you" mode="close" />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isLoading ? (
        <SkeletonList count={3} media={false} />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : !open.length ? (
        <EmptyState art="heart" title="All caught up" body="Reminders and questions from your care team show up here." />
      ) : (
        open.map((n, i) => (
          <Animated.View key={n.id} exiting={FadeOut} layout={LinearTransition}>
            <FadeIn index={i}>
              <NudgeCard nudge={n} />
            </FadeIn>
          </Animated.View>
        ))
      )}
    </Screen>
  );
}

function NudgeCard({ nudge }: { nudge: Nudge }) {
  const qc = useQueryClient();
  const respond = useRespondToNudge({
    mutation: {
      onSuccess: () => {
        haptic.success();
        qc.invalidateQueries({ queryKey: getListNudgesQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
      },
    },
  });
  const urgent = nudge.priority === 'high' || nudge.priority === 'critical';

  return (
    <Card style={{ gap: space.md }}>
      <View style={styles.top}>
        {urgent ? <Pill label="Important" tone="brand" icon="alert-circle" /> : <Pill label={relativeDay(nudge.createdAt)} />}
      </View>
      <View style={{ gap: 4 }}>
        <AppText variant="heading">{nudge.title}</AppText>
        <AppText variant="body" color="ink2">
          {nudge.body}
        </AppText>
      </View>
      {nudge.options.length ? (
        <View style={styles.wrap}>
          {nudge.options.map((o) => (
            <Chip
              key={o.id}
              label={o.label}
              onPress={() => respond.mutate({ id: nudge.id, data: { action: nudge.kind === 'question' ? 'answer' : 'accept', optionId: o.id, answer: o.label } })}
              testID={`nudge-option-${nudge.id}-${o.id}`}
            />
          ))}
        </View>
      ) : (
        <Button label="Got it" size="sm" variant="dark" style={{ alignSelf: 'flex-start' }} loading={respond.isPending} onPress={() => respond.mutate({ id: nudge.id, data: { action: 'accept' } })} />
      )}
      <Button label="Not now" size="sm" variant="ghost" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} onPress={() => respond.mutate({ id: nudge.id, data: { action: 'dismiss' } })} />
      {respond.isError ? (
        <AppText variant="caption" color="brandInk">
          {errorMessage(respond.error)}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
