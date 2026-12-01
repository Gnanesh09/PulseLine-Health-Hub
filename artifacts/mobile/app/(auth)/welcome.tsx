import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { testLogin, useGetSystemStatus, useListTestPersonas } from '@workspace/api-client-react';
import { AppText, Avatar, Button, PressableScale, Skeleton, useBottomInset, useTopInset } from '@/components/ui';
import { Illustration } from '@/components/ui/Card';
import { useSessionLogin } from '@/components/auth/useSessionLogin';
import { useColors } from '@/hooks/useColors';
import { radius, shadow, space } from '@/constants/layout';
import { initials } from '@/lib/format';

export default function Welcome() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const status = useGetSystemStatus();
  const isTest = status.data?.mode === 'test';
  const personas = useListTestPersonas({ query: { enabled: isTest } });
  const patients = (personas.data ?? []).filter((p) => p.role === 'patient');
  const { run, error, busy } = useSessionLogin();

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.canvas }} contentContainerStyle={{ paddingBottom: bottom }} showsVerticalScrollIndicator={false}>
      <LinearGradient colors={[c.brand, '#ff6a4d']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero, { paddingTop: top + space.lg }]}>
        <View style={styles.brandRow}>
          <View style={styles.logo}>
            <Feather name="activity" size={16} color={c.brand} />
          </View>
          <AppText variant="heading" style={{ color: '#fff' }}>
            PulseLine
          </AppText>
        </View>
        <View style={styles.art}>
          <Illustration name="heart" size={210} />
        </View>
      </LinearGradient>

      <View style={styles.body}>
        <View style={{ gap: 8 }}>
          <AppText variant="display">Your whole health, on one line.</AppText>
          <AppText variant="body" color="ink2">
            Reports, medicines, visits and help in an emergency. One PulseLine ID that every hospital can read.
          </AppText>
        </View>

        <View style={{ gap: space.md }}>
          <Button testID="button-create-account" label="Create account" onPress={() => router.push('/sign-up')} />
          <Button testID="button-sign-in" label="I already have an account" variant="outline" onPress={() => router.push('/sign-in')} />
        </View>

        {status.isLoading ? <Skeleton height={120} radius={radius.lg} /> : null}

        {isTest ? (
          <View style={{ gap: space.md }}>
            <View style={styles.demoHead}>
              <AppText variant="heading">Try a demo patient</AppText>
              <AppText variant="caption" color="ink3">
                Test mode, no password
              </AppText>
            </View>
            {personas.isLoading ? (
              <>
                <Skeleton height={72} radius={radius.lg} />
                <Skeleton height={72} radius={radius.lg} />
              </>
            ) : (
              patients.map((p, i) => (
                <PressableScale
                  key={p.userId}
                  testID={`button-persona-${p.userId}`}
                  disabled={busy}
                  onPress={() => run(() => testLogin({ userId: p.userId }))}
                  style={[styles.persona, { backgroundColor: c.surface }, shadow.card]}
                >
                  <Avatar label={initials(p.name)} tone={i % 2 ? 'sun' : 'brand'} />
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyStrong">{p.name}</AppText>
                    <AppText variant="caption" color="ink3" numberOfLines={2}>
                      {p.description}
                    </AppText>
                  </View>
                  <Feather name="arrow-right" size={18} color={c.ink3} />
                </PressableScale>
              ))
            )}
          </View>
        ) : null}

        {error ? (
          <AppText variant="label" color="brandInk" align="center">
            {error}
          </AppText>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 400,
    borderBottomLeftRadius: 40,
    borderBottomRightRadius: 40,
    paddingHorizontal: space.page,
    overflow: 'hidden',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  art: { alignSelf: 'center', marginTop: 40, zIndex: 2 },
  body: { padding: space.page, gap: space.xl, marginTop: space.sm },
  demoHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  persona: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg },
});
