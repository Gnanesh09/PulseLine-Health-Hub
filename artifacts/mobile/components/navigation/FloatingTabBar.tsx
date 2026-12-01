/**
 * The floating dark pill tab bar. The active tab grows into a white capsule
 * with its label; Ask AI sits in the middle as a red button.
 */
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { LinearTransition, FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useColors } from '@/hooks/useColors';
import { radius, shadow, TAB_BAR_BOTTOM_GAP, TAB_BAR_HEIGHT } from '@/constants/layout';
import { AppText, PressableScale } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';

export const TAB_META: Record<string, { label: string; icon: keyof typeof Feather.glyphMap; center?: boolean }> = {
  index: { label: 'Home', icon: 'home' },
  timeline: { label: 'Pulse', icon: 'activity' },
  ai: { label: 'Ask', icon: 'message-circle', center: true },
  records: { label: 'Records', icon: 'folder' },
  care: { label: 'Care', icon: 'plus-square' },
};

export function FloatingTabBar({ state, navigateToTab }: BottomTabBarProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardVisible();
  const bottom = Platform.OS === 'web' ? 20 : Math.max(insets.bottom - 6, 10);

  // Get out of the way while typing.
  if (keyboard) return null;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: bottom + TAB_BAR_BOTTOM_GAP - 10 }]}>
      <View style={[styles.bar, { backgroundColor: c.night }, shadow.float]}>
        {state.routes.map((route, index) => {
          const meta = TAB_META[route.name];
          if (!meta) return null;
          const focused = state.index === index;
          const onPress = () => {
            if (focused) return;
            haptic.tap();
            navigateToTab(route.key);
          };

          if (meta.center) {
            return (
              <PressableScale key={route.key} testID={`tab-${route.name}`} onPress={onPress} haptics={false} scaleTo={0.9}>
                <View style={[styles.center, { backgroundColor: c.brand }, focused && { borderColor: c.sun, borderWidth: 2 }]}>
                  <Feather name="mic" size={22} color="#fff" />
                </View>
              </PressableScale>
            );
          }

          return (
            <PressableScale key={route.key} testID={`tab-${route.name}`} onPress={onPress} haptics={false} scaleTo={0.92}>
              <Animated.View
                layout={LinearTransition.springify().damping(18)}
                style={[styles.item, focused && { backgroundColor: c.surface, paddingHorizontal: 14 }]}
              >
                <Feather name={meta.icon} size={19} color={focused ? c.ink : 'rgba(255,255,255,0.62)'} />
                {focused ? (
                  <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(80)}>
                    <AppText variant="label" weight="semibold">
                      {meta.label}
                    </AppText>
                  </Animated.View>
                ) : null}
              </Animated.View>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  bar: {
    height: TAB_BAR_HEIGHT,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    minWidth: 330,
  },
  item: {
    height: 46,
    minWidth: 46,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  center: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
});
