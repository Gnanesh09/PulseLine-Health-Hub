import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInUp, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import type { AiTurn } from '@workspace/api-client-react';
import { AppText, Illustration, Pill } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { toneColors, urgency } from '@/constants/meta';
import { radius, space } from '@/constants/layout';

export type ChatItem =
  | { id: string; role: 'user'; text: string; voice?: boolean }
  | { id: string; role: 'assistant'; text: string; turn?: AiTurn };

export function MessageBubble({ item }: { item: ChatItem }) {
  const c = useColors();
  if (item.role === 'user') {
    return (
      <Animated.View entering={FadeInUp.duration(260)} style={[styles.user, { backgroundColor: c.night }]}>
        {item.voice ? <Feather name="mic" size={12} color={c.sun} style={{ marginBottom: 2 }} /> : null}
        <AppText variant="body" style={{ color: '#fff' }}>
          {item.text}
        </AppText>
      </Animated.View>
    );
  }

  const t = item.turn;
  return (
    <Animated.View entering={FadeInUp.duration(300)} style={styles.aiRow}>
      <View style={[styles.aiAvatar, { backgroundColor: c.brandSoft }]}>
        <Illustration name="ai" size={26} />
      </View>
      <View style={{ flex: 1, gap: space.sm }}>
        {t?.triage ? <TriageCard triage={t.triage} /> : null}
        <View style={[styles.ai, { backgroundColor: c.surface }]}>
          <AppText variant="body">{item.text}</AppText>
        </View>
        {t?.citations?.length ? (
          <View style={styles.wrap}>
            {t.citations.slice(0, 3).map((ci) => (
              <Pill key={`${ci.sourceType}-${ci.sourceId}`} label={ci.title} icon="file-text" tone="info" />
            ))}
          </View>
        ) : null}
        {t?.actions?.length ? (
          <View style={styles.wrap}>
            {t.actions.map((a) => (
              <Pill key={a.id} label={`${a.title} · ${a.status}`} icon="zap" tone={a.status === 'executed' || a.status === 'approved' ? 'ok' : a.status === 'pending' ? 'warn' : 'neutral'} />
            ))}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

function TriageCard({ triage }: { triage: NonNullable<AiTurn['triage']> }) {
  const u = urgency[triage.urgency] ?? urgency.routine!;
  const tone = toneColors[u.tone];
  return (
    <View style={[styles.triage, { backgroundColor: tone.bg }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Feather name="activity" size={14} color={tone.fg} />
        <AppText variant="label" weight="semibold" style={{ color: tone.fg }}>
          {u.label}
        </AppText>
      </View>
      <AppText variant="label" color="ink">
        {triage.recommendedAction}
      </AppText>
    </View>
  );
}

/** Three bouncing dots while the assistant thinks. */
export function TypingDots() {
  const c = useColors();
  return (
    <View style={styles.aiRow}>
      <View style={[styles.aiAvatar, { backgroundColor: c.brandSoft }]}>
        <Illustration name="ai" size={26} />
      </View>
      <View style={[styles.ai, styles.dots, { backgroundColor: c.surface }]}>
        {[0, 1, 2].map((i) => (
          <Dot key={i} delay={i * 140} color={c.ink3} />
        ))}
      </View>
    </View>
  );
}

function Dot({ delay, color }: { delay: number; color: string }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(delay, withRepeat(withSequence(withTiming(-5, { duration: 260 }), withTiming(0, { duration: 260 })), -1));
  }, [y, delay]);
  const s = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }, s]} />;
}

const styles = StyleSheet.create({
  user: {
    alignSelf: 'flex-end',
    maxWidth: '82%',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 22,
    borderBottomRightRadius: 6,
  },
  aiRow: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', maxWidth: '92%' },
  aiAvatar: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  ai: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 22, borderTopLeftRadius: 6 },
  dots: { flexDirection: 'row', gap: 5, alignSelf: 'flex-start', paddingVertical: 16 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  triage: { padding: space.md, borderRadius: radius.md, gap: 4 },
});
