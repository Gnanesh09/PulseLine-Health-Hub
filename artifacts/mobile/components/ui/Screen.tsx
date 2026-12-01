/**
 * Page shell used by every top-level screen: canvas background, safe-area
 * top padding, room for the floating tab bar, and pull-to-refresh.
 */
import React from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { space, TAB_BAR_BOTTOM_GAP, TAB_BAR_HEIGHT } from '@/constants/layout';
import { AppText } from './AppText';
import { FadeIn } from './FadeIn';

type Props = {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  header?: React.ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  withTabBar?: boolean;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
};

export function useTopInset() {
  const insets = useSafeAreaInsets();
  return Platform.OS === 'web' ? Math.max(insets.top, 67) : insets.top;
}

export function useBottomInset(withTabBar = true) {
  const insets = useSafeAreaInsets();
  const base = Platform.OS === 'web' ? Math.max(insets.bottom, 34) : insets.bottom;
  return withTabBar ? base + TAB_BAR_HEIGHT + TAB_BAR_BOTTOM_GAP + space.xl : base + space.xl;
}

export function Screen({
  children,
  title,
  subtitle,
  right,
  header,
  onRefresh,
  refreshing = false,
  withTabBar = true,
  scroll = true,
  contentStyle,
  testID,
}: Props) {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(withTabBar);

  const head = header ?? (title ? <PageTitle title={title} subtitle={subtitle} right={right} /> : null);
  const body = (
    <>
      {head}
      {children}
    </>
  );

  if (!scroll) {
    return (
      <View testID={testID} style={[styles.fill, { backgroundColor: c.canvas, paddingTop: top + space.sm }]}>
        {body}
      </View>
    );
  }

  return (
    <ScrollView
      testID={testID}
      style={[styles.fill, { backgroundColor: c.canvas }]}
      contentContainerStyle={[{ paddingTop: top + space.sm, paddingBottom: bottom, paddingHorizontal: space.page, gap: space.lg }, contentStyle]}
      showsVerticalScrollIndicator={false}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.brand} /> : undefined}
    >
      {body}
    </ScrollView>
  );
}

export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <FadeIn>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          {subtitle ? (
            <AppText variant="label" color="ink3">
              {subtitle}
            </AppText>
          ) : null}
          <AppText variant="display">{title}</AppText>
        </View>
        {right}
      </View>
    </FadeIn>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, marginBottom: space.xs },
});
