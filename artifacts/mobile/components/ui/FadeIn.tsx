import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { motion } from '@/constants/layout';

/** Content slides up and fades in. `index` staggers items in a list. */
export function FadeIn({ children, index = 0, style }: { children: React.ReactNode; index?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 10) * motion.enterDelayStep)
        .duration(420)
        .springify()
        .damping(motion.softSpring.damping)}
      style={style}
    >
      {children}
    </Animated.View>
  );
}
