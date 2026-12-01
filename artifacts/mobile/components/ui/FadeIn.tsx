import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Plain section wrapper. Entrance animations were removed on purpose (the user
 * asked for no unnecessary motion); `index` is kept so call sites stay simple.
 */
export function FadeIn({ children, style }: { children: React.ReactNode; index?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={style}>{children}</View>;
}
