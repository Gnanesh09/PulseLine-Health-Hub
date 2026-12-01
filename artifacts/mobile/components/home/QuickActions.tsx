import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { AppText, FadeIn, Illustration, PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import type { IllustrationName } from '@/constants/illustrations';
import type { Palette } from '@/constants/colors';
import { radius, space } from '@/constants/layout';

type Action = { key: string; title: string; hint: string; art: IllustrationName; tile: keyof Palette; href: Href };

const ACTIONS: Action[] = [
  { key: 'upload', title: 'Add a report', hint: 'Photo or PDF', art: 'records', tile: 'tileSky', href: '/records/new' },
  { key: 'voice', title: 'Talk to AI', hint: 'Ask by voice', art: 'ai', tile: 'tileRose', href: '/voice' },
  { key: 'book', title: 'Book a visit', hint: 'Nearby hospitals', art: 'care', tile: 'tileMint', href: '/care' },
  { key: 'meds', title: 'Medicines', hint: 'Doses and times', art: 'pills', tile: 'tileSun', href: '/medicines' },
];

/** 2x2 pastel tiles with 3D art. */
export function QuickActions() {
  const c = useColors();
  return (
    <View style={styles.grid}>
      {ACTIONS.map((a, i) => (
        <FadeIn key={a.key} index={i} style={styles.cell}>
          <PressableScale testID={`action-${a.key}`} onPress={() => router.push(a.href)} style={[styles.tile, { backgroundColor: c[a.tile] as string }]}>
            <View style={styles.top}>
              <Illustration name={a.art} size={62} />
              <View style={[styles.arrow, { backgroundColor: 'rgba(255,255,255,0.7)' }]}>
                <Feather name="arrow-up-right" size={14} color={c.ink} />
              </View>
            </View>
            <AppText variant="bodyStrong" weight="semibold">
              {a.title}
            </AppText>
            <AppText variant="caption" color="ink2">
              {a.hint}
            </AppText>
          </PressableScale>
        </FadeIn>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  cell: { width: '48%', flexGrow: 1 },
  tile: { borderRadius: radius.lg, padding: space.lg, gap: 2, minHeight: 140 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: space.sm },
  arrow: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
