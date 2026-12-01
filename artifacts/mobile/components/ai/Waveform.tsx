import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';

const BARS = 28;

/** Animated bars. `level` (0..1) drives height; `idle` makes a soft breathing wave. */
export function Waveform({ level, idle, color, height = 90 }: { level: number; idle?: boolean; color: string; height?: number }) {
  return (
    <View style={[styles.row, { height }]}>
      {Array.from({ length: BARS }).map((_, i) => (
        <Bar key={i} i={i} level={level} idle={!!idle} color={color} max={height} />
      ))}
    </View>
  );
}

function Bar({ i, level, idle, color, max }: { i: number; level: number; idle: boolean; color: string; max: number }) {
  const h = useSharedValue(6);
  // A bell-shaped envelope so the middle bars move most.
  const shape = Math.sin((Math.PI * (i + 0.5)) / BARS) ** 1.4;

  useEffect(() => {
    if (idle) {
      h.value = withRepeat(
        withSequence(withTiming(6 + shape * 16, { duration: 600 + (i % 5) * 90 }), withTiming(6, { duration: 600 + (i % 4) * 110 })),
        -1,
        true,
      );
    } else {
      const jitter = 0.55 + ((i * 37) % 11) / 22 + Math.random() * 0.25;
      h.value = withSpring(Math.max(6, shape * level * jitter * max), { damping: 14, stiffness: 260 });
    }
  }, [level, idle, h, i, shape, max]);

  const style = useAnimatedStyle(() => ({ height: h.value }));
  return <Animated.View style={[styles.bar, { backgroundColor: color, opacity: 0.35 + shape * 0.65 }, style]} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  bar: { width: 5, borderRadius: 3 },
});
