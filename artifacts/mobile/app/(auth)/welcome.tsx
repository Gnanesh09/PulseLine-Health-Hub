import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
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

  const float = useSharedValue(0);
  React.useEffect(() => {
    float.value = withRepeat(withSequence(withTiming(-10, { duration: 1800 }), withTiming(0, { duration: 1800 })), -1, true);
  }, [float]);
  const floatStyle = useAnimatedStyle(() => ({ transform: [{ translateY: float.value }] }));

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
        <Animated.View style={[styles.art, floatStyle]}>
          <Illustration name="heart" size={210} />
        </Animated.View>
        <View style={[styles.orb, { backgroundColor: 'rgba(255,200,61,0.35)', top: 90, right: -40 }]} />
        <View style={[styles.orb, { backgroundColor: 'rgba(255,255,255,0.14)', bottom: -30, left: -50, width: 180, height: 180 }]} />
      </LinearGradient>

      <View style={styles.body}>
        <Animated.View entering={FadeInUp.duration(500)} style={{ gap: 8 }}>
          <AppText variant="display">Your whole health, on one line.</AppText>
          <AppText variant="body" color="ink2">
            Reports, medicines, visits and help in an emergency. One PulseLine ID that every hospital can read.
          </AppText>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(150).duration(500)} style={{ gap: space.md }}>
          <Button testID="button-create-account" label="Create account" onPress={() => router.push('/sign-up')} />
          <Button testID="button-sign-in" label="I already have an account" variant="outline" onPress={() => router.push('/sign-in')} />
        </Animated.View>

        {status.isLoading ? <Skeleton height={120} radius={radius.lg} /> : null}

        {isTest ? (
          <Animated.View entering={FadeInDown.delay(260).duration(500)} style={{ gap: space.md }}>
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
          </Animated.View>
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
  orb: { position: 'absolute', width: 140, height: 140, borderRadius: 999 },
  body: { padding: space.page, gap: space.xl, marginTop: space.sm },
  demoHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  persona: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg },
});
