/**
 * Shimmer skeletons. `Skeleton` is one grey block; the presets below are
 * reused by every screen while its data loads.
 */
import React, { useEffect } from 'react';
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useColors } from '@/hooks/useColors';
import { radius as R, space } from '@/constants/layout';

type Props = {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
};

export function Skeleton({ width = '100%', height = 14, radius = 8, style }: Props) {
  const c = useColors();
  const x = useSharedValue(-1);
  const w = useSharedValue(200);

  useEffect(() => {
    x.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.ease) }), -1, false);
  }, [x]);

  const shimmer = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * w.value }] }));

  return (
    <View
      onLayout={(e) => {
        w.value = e.nativeEvent.layout.width;
      }}
      style={[{ width, height, borderRadius: radius, backgroundColor: c.subtle, overflow: 'hidden' }, style]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, shimmer]}>
        <LinearGradient
          colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.75)', 'rgba(255,255,255,0)']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

/** A white card with a few lines; the default loading row. */
export function SkeletonCard({ lines = 2, media = true, height }: { lines?: number; media?: boolean; height?: number }) {
  const c = useColors();
  return (
    <View style={[styles.card, { backgroundColor: c.surface, minHeight: height }]}>
      {media ? <Skeleton width={52} height={52} radius={16} /> : null}
      <View style={{ flex: 1, gap: 8 }}>
        <Skeleton width="60%" height={14} />
        {Array.from({ length: lines - 1 }).map((_, i) => (
          <Skeleton key={i} width={i % 2 ? '40%' : '85%'} height={11} />
        ))}
      </View>
    </View>
  );
}

export function SkeletonList({ count = 4, media = true }: { count?: number; media?: boolean }) {
  return (
    <View style={{ gap: space.md }}>
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} media={media} />
      ))}
    </View>
  );
}

/** Big hero card placeholder. */
export function SkeletonHero({ height = 180 }: { height?: number }) {
  return <Skeleton height={height} radius={R.xl} />;
}

/** Page title placeholder. */
export function SkeletonTitle() {
  return (
    <View style={{ gap: 10 }}>
      <Skeleton width={120} height={12} />
      <Skeleton width={220} height={26} radius={10} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: R.lg,
  },
});
