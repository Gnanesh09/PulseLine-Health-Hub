import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import type { PatientStats } from '@workspace/api-client-react';
import { AppText, Illustration, PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { radius, shadow, space } from '@/constants/layout';

/** Big red card: the Pulse Line summary with a beating 3D heart. */
export function HeroCard({ stats, pulseId }: { stats: PatientStats; pulseId: string }) {
  const c = useColors();
  const beat = useSharedValue(1);
  useEffect(() => {
    beat.value = withRepeat(
      withSequence(withTiming(1.06, { duration: 220 }), withTiming(1, { duration: 260 }), withTiming(1, { duration: 900 })),
      -1,
    );
  }, [beat]);
  const heart = useAnimatedStyle(() => ({ transform: [{ scale: beat.value }, { rotate: '-8deg' }] }));

  const items = [
    { value: stats.records, label: 'Records' },
    { value: stats.visits, label: 'Visits' },
    { value: `${stats.adherencePercent}%`, label: 'On track' },
  ];

  return (
    <PressableScale testID="card-hero" onPress={() => router.push('/timeline')} scaleTo={0.985} style={[shadow.brand, { borderRadius: radius.xl }]}>
      <LinearGradient colors={[c.brand, '#ff7a52']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        <View style={[styles.glow, { backgroundColor: 'rgba(255,200,61,0.35)' }]} />
        <Animated.View style={[styles.art, heart]}>
          <Illustration name="heart" size={150} />
        </Animated.View>

        <View style={styles.idPill}>
          <Feather name="hash" size={11} color="#fff" />
          <AppText variant="caption" weight="semibold" style={{ color: '#fff' }}>
            {pulseId}
          </AppText>
        </View>
        <AppText variant="title" style={{ color: '#fff', maxWidth: '62%', marginTop: space.md }}>
          Your Pulse Line
        </AppText>
        <AppText variant="label" style={{ color: 'rgba(255,255,255,0.85)', maxWidth: '58%' }}>
          Every report and visit, in order.
        </AppText>

        <View style={styles.stats}>
          {items.map((s) => (
            <View key={s.label} style={styles.stat}>
              <AppText variant="heading" style={{ color: '#fff' }}>
                {s.value}
              </AppText>
              <AppText variant="caption" style={{ color: 'rgba(255,255,255,0.8)' }}>
                {s.label}
              </AppText>
            </View>
          ))}
          <View style={styles.go}>
            <Feather name="arrow-up-right" size={18} color={c.brand} />
          </View>
        </View>
      </LinearGradient>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, padding: space.xl, overflow: 'hidden', minHeight: 200 },
  glow: { position: 'absolute', width: 220, height: 220, borderRadius: 999, top: -60, right: -60 },
  art: { position: 'absolute', right: -6, top: 4 },
  idPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  stats: { flexDirection: 'row', alignItems: 'center', gap: space.lg, marginTop: space.xl },
  stat: { gap: 0 },
  go: {
    marginLeft: 'auto',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
