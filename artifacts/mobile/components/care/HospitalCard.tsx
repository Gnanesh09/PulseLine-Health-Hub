import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import type { HospitalCard as Hospital } from '@workspace/api-client-react';
import { AppText, Illustration, Pill, PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { radius, shadow, space } from '@/constants/layout';
import { titleCase } from '@/lib/format';

/** One nearby hospital: distance, open state, call and directions. */
export function HospitalCard({ hospital, index }: { hospital: Hospital; index: number }) {
  const c = useColors();
  const tiles = [c.tileMint, c.tileSky, c.tileSun, c.tileRose];
  return (
    <PressableScale
      testID={`hospital-${hospital.id}`}
      onPress={() => router.push({ pathname: '/care/[id]', params: { id: String(hospital.id), name: hospital.name } })}
      scaleTo={0.985}
      style={[styles.card, { backgroundColor: c.surface }, shadow.card]}
    >
      <View style={styles.top}>
        <View style={[styles.art, { backgroundColor: tiles[index % tiles.length] }]}>
          <Illustration name="care" size={50} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <AppText variant="bodyStrong" numberOfLines={2}>
            {hospital.name}
          </AppText>
          <AppText variant="caption" color="ink3" numberOfLines={1}>
            {titleCase(hospital.type)} · {hospital.city}
            {hospital.distanceKm != null ? ` · ${hospital.distanceKm.toFixed(1)} km` : ''}
          </AppText>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
            {hospital.open24x7 ? (
              <Pill label="Open 24x7" tone="ok" />
            ) : hospital.openNow ? (
              <Pill label="Open now" tone="ok" />
            ) : (
              <Pill label="Closed now" />
            )}
          </View>
        </View>
      </View>
      <View style={[styles.actions, { borderTopColor: c.line }]}>
        <Action icon="phone" label="Call" onPress={() => Linking.openURL(`tel:${hospital.phone}`)} />
        <Action icon="navigation" label="Directions" onPress={() => Linking.openURL(hospital.directionsUrl)} />
        <Action icon="calendar" label="Book" strong onPress={() => router.push({ pathname: '/care/[id]', params: { id: String(hospital.id), name: hospital.name } })} />
      </View>
    </PressableScale>
  );
}

function Action({ icon, label, onPress, strong }: { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void; strong?: boolean }) {
  const c = useColors();
  return (
    <PressableScale onPress={onPress} style={[styles.action, strong && { backgroundColor: c.night }]}>
      <Feather name={icon} size={14} color={strong ? '#fff' : c.ink} />
      <AppText variant="label" style={{ color: strong ? '#fff' : c.ink }}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, padding: space.md, gap: space.md },
  top: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  art: { width: 64, height: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md },
  action: {
    flex: 1,
    height: 38,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#f6f1ed',
  },
});
