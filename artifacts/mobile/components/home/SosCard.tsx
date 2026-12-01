import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming, Easing } from 'react-native-reanimated';
import { AppText, Illustration, PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { radius, shadow, space } from '@/constants/layout';

/** Dark emergency card with a pulsing ring. Opens the SOS flow. */
export function SosCard() {
  const c = useColors();
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false);
  }, [pulse]);
  const ring = useAnimatedStyle(() => ({ opacity: 1 - pulse.value, transform: [{ scale: 0.7 + pulse.value * 0.8 }] }));

  return (
    <PressableScale testID="card-sos" onPress={() => router.push('/sos')} scaleTo={0.985} style={[styles.card, { backgroundColor: c.night }, shadow.float]}>
      <View style={styles.artWrap}>
        <Animated.View style={[styles.ring, { borderColor: c.brand }, ring]} />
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
  ring: { position: 'absolute', width: 62, height: 62, borderRadius: 31, borderWidth: 2 },
  go: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
