import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInUp, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import type { AiTurn } from '@workspace/api-client-react';
import { AppText, Illustration, Pill, PressableScale } from '@/components/ui';
import { ActionCard, TriageCard } from '@/components/ai/Cards';
import { useColors } from '@/hooks/useColors';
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
        {t?.actions?.map((a) => <ActionCard key={a.id} action={a} />)}
        {t ? <Trace turn={t} /> : null}
      </View>
    </Animated.View>
  );
}

/** "How PulseLine thought": the steps and tools behind an answer. */
function Trace({ turn }: { turn: AiTurn }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  if (!turn.steps.length && !turn.toolCalls.length) return null;
  return (
    <View style={[styles.trace, { backgroundColor: c.subtle }]}>
      <PressableScale testID="button-toggle-trace" haptics={false} scaleTo={0.99} onPress={() => setOpen((o) => !o)} style={styles.traceHead}>
        <Feather name="zap" size={12} color={c.warn} />
        <AppText variant="caption" color="ink3" style={{ flex: 1 }}>
          How PulseLine thought
        </AppText>
        <Feather name={open ? 'chevron-up' : 'chevron-down'} size={14} color={c.ink3} />
      </PressableScale>
      {open ? (
        <View style={{ gap: 6, paddingTop: 4 }}>
          {turn.steps.map((s, i) => (
            <View key={`s${i}`} style={styles.traceRow}>
              <View style={[styles.traceDot, { backgroundColor: s.status === 'ok' ? c.brand : s.status === 'error' ? c.brandDeep : c.lineStrong }]} />
              <View style={{ flex: 1 }}>
                <AppText variant="caption" weight="semibold">
                  {s.label}
                  {s.durationMs != null ? ` · ${s.durationMs} ms` : ''}
                </AppText>
                {s.detail ? (
                  <AppText variant="caption" color="ink3">
                    {s.detail}
                  </AppText>
                ) : null}
              </View>
            </View>
          ))}
          {turn.toolCalls.map((tc, i) => (
            <View key={`t${i}`} style={styles.traceRow}>
              <View style={[styles.traceDot, { backgroundColor: c.sun, borderRadius: 2 }]} />
              <View style={{ flex: 1 }}>
                <AppText variant="caption" weight="semibold">
                  {tc.tool} ({tc.status})
                </AppText>
                {tc.resultPreview ? (
                  <AppText variant="caption" color="ink3" numberOfLines={2}>
                    {tc.resultPreview}
                  </AppText>
                ) : null}
              </View>
            </View>
          ))}
          {turn.model ? (
            <AppText variant="caption" color="ink3">
              Model: {turn.model}
            </AppText>
          ) : null}
        </View>
      ) : null}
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
  trace: { borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  traceHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  traceRow: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  traceDot: { width: 8, height: 8, borderRadius: 4, marginTop: 4 },
});
