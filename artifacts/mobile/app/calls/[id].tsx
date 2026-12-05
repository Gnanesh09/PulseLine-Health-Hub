/** One phone call: live status while it runs, then summary, recording and transcript. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { getGetPhoneCallQueryKey, useGetPhoneCall } from '@workspace/api-client-react';
import { AppText, Card, EmptyState, ErrorState, FadeIn, InfoRow, Screen, SectionHeader, SheetHeader, Skeleton, SkeletonList } from '@/components/ui';
import { ActiveCallCard, OPEN_PHASES, PhaseBadge, RecordingPlayer, durationText } from '@/components/calls/CallsKit';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { radius, space } from '@/constants/layout';

export default function CallDetailScreen() {
  const c = useColors();
  const { id: raw } = useLocalSearchParams<{ id: string }>();
  const id = Number(raw);
  const q = useGetPhoneCall(id, {
    query: {
      queryKey: getGetPhoneCallQueryKey(id),
      enabled: Number.isFinite(id),
      refetchInterval: (s) => (s.state.data && [...OPEN_PHASES, 'scheduled'].includes(s.state.data.phase) ? 3000 : false),
    },
  });
  const header = <SheetHeader title="Call" subtitle={q.data ? formatDateTime(q.data.startedAt ?? q.data.scheduledAt ?? q.data.createdAt) : undefined} />;

  if (q.isLoading) {
    return (
      <Screen withTabBar={false} header={header}>
        <Skeleton height={90} radius={radius.lg} />
        <SkeletonList count={4} media={false} />
      </Screen>
    );
  }
  if (q.isError || !q.data) {
    return (
      <Screen withTabBar={false} header={header}>
        <ErrorState message={errorMessage(q.error, 'This call could not be loaded.')} onRetry={() => q.refetch()} />
      </Screen>
    );
  }
  const call = q.data;
  const open = [...OPEN_PHASES, 'scheduled'].includes(call.phase);
  const ex = call.extracted as Record<string, unknown> | null | undefined;
  const followUps = ex && Array.isArray(ex.follow_ups) ? (ex.follow_ups as unknown[]).map(String) : [];
  const rows = [
    { icon: 'activity' as const, label: 'Status', value: call.status },
    { icon: 'clock' as const, label: 'Duration', value: durationText(call.durationSec) },
    { icon: 'globe' as const, label: 'Language', value: call.languageLabel },
    { icon: 'phone' as const, label: 'Phone', value: call.toPhone },
    { icon: 'message-square' as const, label: 'Reason', value: call.purpose ?? '' },
    { icon: 'log-out' as const, label: 'Ended', value: call.terminationReason ?? '' },
    { icon: 'server' as const, label: 'Line', value: call.account ? `Account ${call.account}` : '' },
  ].filter((r) => r.value);

  return (
    <Screen testID="screen-call-detail" withTabBar={false} header={header} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <FadeIn style={{ gap: space.md }}>
        {open ? <ActiveCallCard call={call} /> : <PhaseBadge phase={call.phase} />}
        {call.error && call.phase === 'failed' ? (
          <View testID="text-call-error" style={[styles.error, { backgroundColor: c.brandSoft }]}>
            <AppText variant="label" color="brandInk">
              {call.error}
            </AppText>
          </View>
        ) : null}
      </FadeIn>

      {call.summary ? (
        <FadeIn index={1} style={{ gap: space.sm }}>
          <SectionHeader title="Summary" />
          <Card style={{ gap: space.sm }}>
            <AppText testID="text-call-summary">{call.summary}</AppText>
            {followUps.map((f, i) => (
              <AppText key={i} variant="label" color="ink2">
                {`\u2022 ${f}`}
              </AppText>
            ))}
          </Card>
        </FadeIn>
      ) : null}

      {call.hasRecording ? (
        <FadeIn index={2} style={{ gap: space.sm }}>
          <SectionHeader title="Recording" />
          <RecordingPlayer callId={call.id} />
        </FadeIn>
      ) : null}

      <FadeIn index={3} style={{ gap: space.sm }}>
        <SectionHeader title="Transcript" />
        {call.transcript.length === 0 ? (
          <EmptyState art="ai" title={open ? 'Transcript comes after the call' : 'No transcript'} body={open ? 'It shows up here a few seconds after you hang up.' : 'Nothing was said on this call.'} />
        ) : (
          <View testID="list-transcript" style={{ gap: space.sm }}>
            {call.transcript.map((l, i) => {
              const me = l.role === 'patient';
              return (
                <View key={i} style={[styles.bubble, me ? { alignSelf: 'flex-end', backgroundColor: c.brand, borderBottomRightRadius: 6 } : { alignSelf: 'flex-start', backgroundColor: c.surface, borderColor: c.line, borderWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: 6 }]}>
                  <AppText variant="overline" style={{ color: me ? 'rgba(255,255,255,0.75)' : c.ink3 }}>
                    {me ? 'YOU' : 'PULSELINE CARE'}
                  </AppText>
                  <AppText style={{ color: me ? '#fff' : c.ink }}>{l.text}</AppText>
                </View>
              );
            })}
          </View>
        )}
      </FadeIn>

      <FadeIn index={4} style={{ gap: space.sm }}>
        <SectionHeader title="Details" />
        <Card style={{ paddingVertical: space.xs }}>
          {rows.map((r, i) => (
            <InfoRow key={r.label} icon={r.icon} label={r.label} value={r.value} last={i === rows.length - 1} />
          ))}
        </Card>
      </FadeIn>
    </Screen>
  );
}

const styles = StyleSheet.create({
  error: { borderRadius: radius.md, padding: space.md },
  bubble: { maxWidth: '86%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
});
