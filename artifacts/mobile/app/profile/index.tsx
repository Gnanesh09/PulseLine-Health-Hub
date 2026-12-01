/** Profile: the Pulse card with QR, health basics, family and sign out. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import QRCode from 'react-native-qrcode-svg';
import { useGetMyProfile, useGetPulseCard, useListFamily } from '@workspace/api-client-react';
import { AppText, Avatar, Button, Card, ErrorState, FadeIn, IconButton, InfoRow, Pill, Screen, SectionHeader, SheetHeader, Skeleton, SkeletonList } from '@/components/ui';
import { useAuth } from '@/providers/AuthProvider';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { initials, shortDate, titleCase } from '@/lib/format';
import { radius, shadow, space } from '@/constants/layout';

export default function ProfileScreen() {
  const c = useColors();
  const { signOut } = useAuth();
  const profile = useGetMyProfile();
  const card = useGetPulseCard();
  const family = useListFamily();
  const p = profile.data;

  const header = <SheetHeader title="Profile" right={<IconButton testID="button-edit-profile" icon="edit-2" onPress={() => router.push('/profile/edit')} />} />;

  if (profile.isLoading) {
    return (
      <Screen withTabBar={false} header={header}>
        <Skeleton height={220} radius={radius.xl} />
        <SkeletonList count={4} media={false} />
      </Screen>
    );
  }
  if (profile.isError || !p) {
    return (
      <Screen withTabBar={false} header={header}>
        <ErrorState message={errorMessage(profile.error)} onRetry={() => profile.refetch()} />
      </Screen>
    );
  }

  const rows = [
    { icon: 'calendar' as const, label: 'Age', value: p.age != null ? `${p.age} years` : p.dateOfBirth ? shortDate(p.dateOfBirth) : '' },
    { icon: 'user' as const, label: 'Gender', value: p.gender ? titleCase(p.gender) : '' },
    { icon: 'droplet' as const, label: 'Blood group', value: p.bloodGroup ?? '' },
    { icon: 'maximize-2' as const, label: 'Height', value: p.heightCm ? `${p.heightCm} cm` : '' },
    { icon: 'bar-chart' as const, label: 'Weight', value: p.weightKg ? `${p.weightKg} kg` : '' },
    { icon: 'map-pin' as const, label: 'City', value: [p.city, p.state].filter(Boolean).join(', ') },
    { icon: 'phone' as const, label: 'Phone', value: p.phone ?? '' },
    { icon: 'heart' as const, label: 'Emergency contact', value: [p.emergencyContactName, p.emergencyContactPhone].filter(Boolean).join(' · ') },
  ].filter((r) => r.value);

  return (
    <Screen testID="screen-profile" withTabBar={false} header={header} onRefresh={() => profile.refetch()} refreshing={profile.isRefetching}>
      <FadeIn>
        <LinearGradient colors={[c.night, c.night2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.card, shadow.float]}>
          <View style={[styles.glow, { backgroundColor: 'rgba(245,59,42,0.35)' }]} />
          <View style={styles.cardTop}>
            <Avatar label={initials(p.name)} size={52} tone="sun" />
            <View style={{ flex: 1 }}>
              <AppText variant="heading" style={{ color: '#fff' }} numberOfLines={1}>
                {p.name}
              </AppText>
              <AppText variant="caption" style={{ color: 'rgba(255,255,255,0.7)' }}>
                PulseLine ID
              </AppText>
              <AppText variant="bodyStrong" style={{ color: c.sun, letterSpacing: 1 }}>
                {p.pulseId}
              </AppText>
            </View>
            <View style={styles.qr}>
              {card.data ? <QRCode value={card.data.qrPayload} size={84} color={c.night} backgroundColor="#fff" /> : <Skeleton width={84} height={84} />}
            </View>
          </View>
          <AppText variant="caption" style={{ color: 'rgba(255,255,255,0.7)' }}>
            Show this at any hospital. They scan it to see your history.
          </AppText>
        </LinearGradient>
      </FadeIn>

      {p.conditions.length || p.allergies.length ? (
        <FadeIn index={1} style={{ gap: space.sm }}>
          <SectionHeader title="Health notes" />
          <View style={styles.wrap}>
            {p.conditions.map((x) => (
              <Pill key={`c-${x}`} label={x} tone="info" icon="clipboard" />
            ))}
            {p.allergies.map((x) => (
              <Pill key={`a-${x}`} label={`Allergy: ${x}`} tone="brand" icon="alert-circle" />
            ))}
          </View>
        </FadeIn>
      ) : null}

      <FadeIn index={2} style={{ gap: space.sm }}>
        <SectionHeader title="Details" action="Edit" onAction={() => router.push('/profile/edit')} />
        <Card style={{ paddingVertical: space.xs }}>
          {rows.length ? (
            rows.map((r, i) => <InfoRow key={r.label} icon={r.icon} label={r.label} value={r.value} last={i === rows.length - 1} />)
          ) : (
            <AppText variant="label" color="ink3" style={{ paddingVertical: space.md }}>
              Add your details so doctors have them in an emergency.
            </AppText>
          )}
        </Card>
      </FadeIn>

      {family.data?.length ? (
        <FadeIn index={3} style={{ gap: space.sm }}>
          <SectionHeader title="Family" />
          <Card style={{ paddingVertical: space.xs }}>
            {family.data.map((f, i) => (
              <View key={f.id} style={[styles.member, i < family.data!.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
                <Avatar label={initials(f.name)} size={40} tone={i % 2 ? 'sun' : 'brand'} />
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyStrong">{f.name}</AppText>
                  <AppText variant="caption" color="ink3">
                    {titleCase(f.relation)}
                    {f.age != null ? ` · ${f.age} yrs` : ''}
                  </AppText>
                </View>
                {f.isCaregiver ? <Pill label="Caregiver" tone="ok" /> : null}
              </View>
            ))}
          </Card>
        </FadeIn>
      ) : null}

      <Button testID="button-sign-out" label="Sign out" icon="log-out" variant="outline" onPress={signOut} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, padding: space.xl, gap: space.lg, overflow: 'hidden' },
  glow: { position: 'absolute', width: 200, height: 200, borderRadius: 999, top: -80, left: -60 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  qr: { padding: 8, backgroundColor: '#fff', borderRadius: 16 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  member: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
});
