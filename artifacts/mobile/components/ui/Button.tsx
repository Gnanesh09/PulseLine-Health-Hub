import React from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { radius, shadow } from '@/constants/layout';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

type Variant = 'primary' | 'dark' | 'soft' | 'outline' | 'ghost';

type Props = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: keyof typeof Feather.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  size?: 'md' | 'lg' | 'sm';
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Button({ label, onPress, variant = 'primary', icon, loading, disabled, size = 'lg', style, testID }: Props) {
  const c = useColors();
  const bg = { primary: c.brand, dark: c.night, soft: c.brandSoft, outline: c.surface, ghost: 'transparent' }[variant];
  const fg = { primary: '#fff', dark: '#fff', soft: c.brandInk, outline: c.ink, ghost: c.brandInk }[variant];
  const h = size === 'lg' ? 54 : size === 'md' ? 46 : 38;

  return (
    <PressableScale
      testID={testID}
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.base,
        { backgroundColor: bg, height: h, paddingHorizontal: size === 'sm' ? 14 : 20 },
        variant === 'outline' && { borderWidth: 1, borderColor: c.lineStrong },
        variant === 'primary' && shadow.brand,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Feather name={icon} size={size === 'sm' ? 15 : 18} color={fg} /> : null}
          <AppText variant={size === 'sm' ? 'label' : 'bodyStrong'} weight="semibold" style={{ color: fg }}>
            {label}
          </AppText>
        </View>
      )}
    </PressableScale>
  );
}

/** Round icon-only button (header actions, close, etc). */
export function IconButton({
  icon,
  onPress,
  tone = 'surface',
  size = 44,
  testID,
  badge,
}: {
  icon: keyof typeof Feather.glyphMap;
  onPress?: () => void;
  tone?: 'surface' | 'brand' | 'dark' | 'soft' | 'glass';
  size?: number;
  testID?: string;
  badge?: number;
}) {
  const c = useColors();
  const bg = { surface: c.surface, brand: c.brand, dark: c.night, soft: c.brandSoft, glass: 'rgba(255,255,255,0.22)' }[tone];
  const fg = { surface: c.ink, brand: '#fff', dark: '#fff', soft: c.brandInk, glass: '#fff' }[tone];
  return (
    <PressableScale
      testID={testID}
      onPress={onPress}
      style={[styles.icon, { width: size, height: size, backgroundColor: bg }, tone === 'surface' && shadow.card]}
    >
      <Feather name={icon} size={size * 0.43} color={fg} />
      {badge ? (
        <View style={[styles.badge, { backgroundColor: c.brand, borderColor: c.surface }]}>
          <AppText variant="overline" style={{ color: '#fff', letterSpacing: 0 }}>
            {badge > 9 ? '9+' : badge}
          </AppText>
        </View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  icon: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
});
