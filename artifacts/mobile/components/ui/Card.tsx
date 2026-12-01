import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { radius, shadow, space } from '@/constants/layout';
import { illustrations, type IllustrationName } from '@/constants/illustrations';
import type { Palette } from '@/constants/colors';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

/** White rounded card. Pass onPress to make it tappable. */
export function Card({
  children,
  style,
  onPress,
  tone = 'surface',
  testID,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  tone?: keyof Palette;
  testID?: string;
}) {
  const c = useColors();
  const base = [styles.card, { backgroundColor: c[tone] as string }, tone === 'surface' && shadow.card, style];
  if (onPress)
    return (
      <PressableScale testID={testID} onPress={onPress} style={base}>
        {children}
      </PressableScale>
    );
  return (
    <View testID={testID} style={base}>
      {children}
    </View>
  );
}

/** A 3D illustration image. */
export function Illustration({ name, size = 64, style }: { name: IllustrationName; size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ width: size, height: size }, style]}>
      <Image source={illustrations[name]} style={{ width: '100%', height: '100%' }} contentFit="contain" transition={250} />
    </View>
  );
}

/** Section title with an optional "See all" link. */
export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.section}>
      <AppText variant="heading">{title}</AppText>
      {action && onAction ? (
        <PressableScale onPress={onAction} style={styles.sectionAction} hitSlop={10}>
          <AppText variant="label" color="brandInk">
            {action}
          </AppText>
          <Feather name="chevron-right" size={15} color="#c4281a" />
        </PressableScale>
      ) : null}
    </View>
  );
}

/** Small rounded label: status, flags, tags. */
export function Pill({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: 'neutral' | 'brand' | 'ok' | 'warn' | 'info' | 'dark';
  icon?: keyof typeof Feather.glyphMap;
}) {
  const c = useColors();
  const map = {
    neutral: [c.subtle, c.ink2],
    brand: [c.brandSoft, c.brandInk],
    ok: [c.okSoft, c.ok],
    warn: [c.warnSoft, c.warn],
    info: [c.infoSoft, c.info],
    dark: [c.night, '#fff'],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      {icon ? <Feather name={icon} size={11} color={fg} /> : null}
      <AppText variant="caption" weight="semibold" style={{ color: fg }}>
        {label}
      </AppText>
    </View>
  );
}

/** Horizontal filter chip. */
export function Chip({ label, active, onPress, testID }: { label: string; active?: boolean; onPress?: () => void; testID?: string }) {
  const c = useColors();
  return (
    <PressableScale
      testID={testID}
      onPress={onPress}
      style={[
        styles.chip,
        active ? { backgroundColor: c.night, borderColor: c.night } : { backgroundColor: c.surface, borderColor: c.line },
      ]}
    >
      <AppText variant="label" weight={active ? 'semibold' : 'medium'} style={{ color: active ? '#fff' : c.ink2 }}>
        {label}
      </AppText>
    </PressableScale>
  );
}

/** Initials avatar on a warm gradient-free disc. */
export function Avatar({ label, size = 44, tone = 'brand' }: { label: string; size?: number; tone?: 'brand' | 'sun' | 'dark' }) {
  const c = useColors();
  const bg = { brand: c.brandSoft, sun: c.sunSoft, dark: c.night }[tone];
  const fg = { brand: c.brandInk, sun: c.warn, dark: '#fff' }[tone];
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}>
      <AppText variant="bodyStrong" weight="bold" style={{ color: fg, fontSize: size * 0.36 }}>
        {label}
      </AppText>
    </View>
  );
}

/** Label + value row used in detail screens. */
export function InfoRow({ icon, label, value, last }: { icon: keyof typeof Feather.glyphMap; label: string; value: string; last?: boolean }) {
  const c = useColors();
  return (
    <View style={[styles.info, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
      <View style={[styles.infoIcon, { backgroundColor: c.subtle }]}>
        <Feather name={icon} size={15} color={c.ink2} />
      </View>
      <AppText variant="body" color="ink3" style={{ flex: 1 }}>
        {label}
      </AppText>
      <AppText variant="bodyStrong" style={{ flexShrink: 1, textAlign: 'right' }} numberOfLines={2}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, padding: space.lg },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.sm },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  chip: { paddingHorizontal: 16, height: 38, borderRadius: radius.pill, borderWidth: 1, justifyContent: 'center' },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  info: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 13 },
  infoIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
