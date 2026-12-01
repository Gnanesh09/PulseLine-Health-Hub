import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import type { TimelineEvent } from '@workspace/api-client-react';
import { AppText, PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { timelineKind, toneColors } from '@/constants/meta';
import { space } from '@/constants/layout';
import { dayMonth, time } from '@/lib/format';

/**
 * One event on the Pulse Line. `compact` is the Home-card version;
 * the full version draws the vertical line used on the Pulse tab.
 */
export function EventRow({ event, compact, last }: { event: TimelineEvent; compact?: boolean; last?: boolean }) {
  const c = useColors();
  const meta = timelineKind[event.kind] ?? { icon: 'circle' as const, tone: 'neutral' as const };
  const tone = toneColors[meta.tone];
  const opensRecord = event.refType === 'record' && event.refId;

  const body = (
    <View style={styles.row}>
      <View style={styles.rail}>
        <View style={[styles.dot, { backgroundColor: tone.bg }]}>
          <Feather name={meta.icon} size={15} color={tone.fg} />
        </View>
        {!compact && !last ? <View style={[styles.line, { backgroundColor: c.line }]} /> : null}
      </View>
      <View
        style={[
          styles.text,
          compact && !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
          !compact && { paddingBottom: space.xl },
        ]}
      >
        <View style={styles.top}>
          <AppText variant="bodyStrong" numberOfLines={2} style={{ flex: 1 }}>
            {event.title}
          </AppText>
          {opensRecord ? <Feather name="chevron-right" size={16} color={c.ink3} /> : null}
        </View>
        {event.description && !compact ? (
          <AppText variant="label" color="ink2" numberOfLines={3}>
            {event.description}
          </AppText>
        ) : null}
        <AppText variant="caption" color="ink3">
          {dayMonth(event.occurredAt)} · {time(event.occurredAt)}
          {event.organizationName ? ` · ${event.organizationName}` : ''}
        </AppText>
      </View>
    </View>
  );

  if (!opensRecord) return body;
  return (
    <PressableScale testID={`event-${event.id}`} scaleTo={0.99} onPress={() => router.push(`/records/${event.refId}`)}>
      {body}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
  rail: { alignItems: 'center', paddingTop: 10 },
  dot: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  line: { width: 2, flex: 1, marginTop: 4, borderRadius: 1 },
  text: { flex: 1, gap: 3, paddingVertical: 10 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
});
