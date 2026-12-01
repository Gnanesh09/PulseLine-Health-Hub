import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { space } from '@/constants/layout';
import { AppText } from './AppText';
import { IconButton } from './Button';

/** Header for pushed and modal screens: back/close button, title, optional action. */
export function SheetHeader({
  title,
  subtitle,
  mode = 'back',
  right,
  onClose,
}: {
  title?: string;
  subtitle?: string;
  mode?: 'back' | 'close';
  right?: React.ReactNode;
  onClose?: () => void;
}) {
  const close = onClose ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <View style={styles.row}>
      <IconButton testID="button-back" icon={mode === 'close' ? 'x' : 'chevron-left'} onPress={close} />
      <View style={{ flex: 1, alignItems: 'center' }}>
        {subtitle ? (
          <AppText variant="caption" color="ink3">
            {subtitle}
          </AppText>
        ) : null}
        {title ? (
          <AppText variant="heading" numberOfLines={1}>
            {title}
          </AppText>
        ) : null}
      </View>
      <View style={{ minWidth: 44, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.sm },
});
