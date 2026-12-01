import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Avatar, FadeIn, IconButton, PressableScale } from '@/components/ui';
import { firstName, initials, longToday } from '@/lib/format';
import { space } from '@/constants/layout';

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Avatar + greeting on the left, SOS and notifications on the right. */
export function HomeHeader({ name, nudges }: { name: string; nudges: number }) {
  return (
    <FadeIn>
      <View style={styles.row}>
        <PressableScale testID="button-profile" onPress={() => router.push('/profile')}>
          <Avatar label={initials(name)} size={48} />
        </PressableScale>
        <View style={{ flex: 1 }}>
          <AppText variant="caption" color="ink3">
            {longToday()}
          </AppText>
          <AppText variant="title" numberOfLines={1}>
            {greeting()}, {firstName(name)}
          </AppText>
        </View>
        <IconButton testID="button-nudges" icon="bell" badge={nudges} onPress={() => router.push('/nudges')} />
      </View>
    </FadeIn>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
