import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { AppText, Illustration, PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { radius, shadow, space } from '@/constants/layout';

/** Dark emergency card. Opens the SOS flow. */
export function SosCard() {
  const c = useColors();

  return (
    <PressableScale testID="card-sos" onPress={() => router.push('/sos')} scaleTo={0.985} style={[styles.card, { backgroundColor: c.night }, shadow.float]}>
      <View style={styles.artWrap}>
        <Illustration name="sos" size={62} />
      </View>
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong" weight="semibold" style={{ color: '#fff' }}>
          Need help right now?
        </AppText>
        <AppText variant="caption" style={{ color: 'rgba(255,255,255,0.7)' }}>
          SOS alerts the nearest hospitals with your health card.
        </AppText>
      </View>
      <View style={[styles.go, { backgroundColor: c.brand }]}>
        <Feather name="alert-triangle" size={17} color="#fff" />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg },
  artWrap: { width: 62, height: 62, alignItems: 'center', justifyContent: 'center' },
  go: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
