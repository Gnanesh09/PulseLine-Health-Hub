/** Empty, error and "key not set" states shared by every screen. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { radius, space } from '@/constants/layout';
import type { IllustrationName } from '@/constants/illustrations';
import { AppText } from './AppText';
import { Button } from './Button';
import { Illustration } from './Card';
import { FadeIn } from './FadeIn';

export function EmptyState({
  art,
  title,
  body,
  action,
  onAction,
}: {
  art: IllustrationName;
  title: string;
  body?: string;
  action?: string;
  onAction?: () => void;
}) {
  const c = useColors();
  return (
    <FadeIn>
      <View style={[styles.box, { backgroundColor: c.surface }]}>
        <Illustration name={art} size={96} />
        <AppText variant="heading" align="center">
          {title}
        </AppText>
        {body ? (
          <AppText variant="body" color="ink3" align="center">
            {body}
          </AppText>
        ) : null}
        {action && onAction ? <Button label={action} onPress={onAction} size="md" style={{ marginTop: space.sm }} /> : null}
      </View>
    </FadeIn>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const c = useColors();
  return (
    <View style={[styles.box, { backgroundColor: c.surface }]}>
      <View style={[styles.errIcon, { backgroundColor: c.brandSoft }]}>
        <Feather name="wifi-off" size={22} color={c.brandInk} />
      </View>
      <AppText variant="heading" align="center">
        Could not load this
      </AppText>
      <AppText variant="body" color="ink3" align="center">
        {message ?? 'Check your connection and try again.'}
      </AppText>
      {onRetry ? <Button label="Try again" icon="refresh-cw" variant="dark" size="md" onPress={onRetry} /> : null}
    </View>
  );
}

/** Shown when a feature needs an API key the server does not have. */
export function KeyMissingNote({ keys }: { keys: string[] }) {
  const c = useColors();
  if (!keys.length) return null;
  return (
    <View style={[styles.note, { backgroundColor: c.warnSoft }]}>
      <Feather name="key" size={14} color={c.warn} />
      <AppText variant="caption" style={{ color: c.warn, flex: 1 }}>
        Key not set: {keys.join(', ')}. Some answers are simpler without it.
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.xl, padding: space.xxl, alignItems: 'center', gap: space.sm },
  errIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: space.md, borderRadius: radius.md },
});
