import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import type { PatientStats } from '@workspace/api-client-react';
import { AppText, Illustration, PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { radius, shadow, space } from '@/constants/layout';

/** Big red card: the Pulse Line summary with a 3D heart. */
export function HeroCard({ stats, pulseId }: { stats: PatientStats; pulseId: string }) {
  const c = useColors();

  const items = [
    { value: stats.records, label: 'Records' },
    { value: stats.visits, label: 'Visits' },
    { value: `${stats.adherencePercent}%`, label: 'On track' },
  ];

  return (
    <PressableScale testID="card-hero" onPress={() => router.push('/timeline')} scaleTo={0.985} style={[shadow.brand, { borderRadius: radius.xl }]}>
      <LinearGradient colors={[c.brand, '#ff7a52']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        <View style={styles.art}>
          <Illustration name="heart" size={150} />
        </View>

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
  art: { position: 'absolute', right: -6, top: 4, transform: [{ rotate: '-8deg' }] },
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
