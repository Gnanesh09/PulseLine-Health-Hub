/** Profile: the Pulse card with QR, health basics, family and sign out. */
import React, { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import QRCode from 'react-native-qrcode-svg';
import { useGetMyProfile, useGetPulseCard, useGetSystemStatus, useListFamily } from '@workspace/api-client-react';
import { AppText, Avatar, Button, Card, ErrorState, FadeIn, IconButton, InfoRow, Pill, PressableScale, Screen, SectionHeader, SheetHeader, Skeleton, SkeletonList } from '@/components/ui';
import { useAuth } from '@/providers/AuthProvider';
import { PhoneCallPanel } from '@/components/calls/CallsKit';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { initials, shortDate, titleCase } from '@/lib/format';
import { radius, shadow, space } from '@/constants/layout';

export default function ProfileScreen() {
  const c = useColors();
  const { signOut } = useAuth();
  const profile = useGetMyProfile();
  const card = useGetPulseCard();
  const family = useListFamily();
  const status = useGetSystemStatus();
  const [copied, setCopied] = useState(false);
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
    { icon: 'calendar' as const, label: 'Age', value: [p.age != null ? `${p.age} years` : '', p.dateOfBirth ? shortDate(p.dateOfBirth) : ''].filter(Boolean).join(' · ') },
    { icon: 'user' as const, label: 'Gender', value: p.gender ? titleCase(p.gender) : '' },
    { icon: 'droplet' as const, label: 'Blood group', value: p.bloodGroup ?? '' },
    { icon: 'maximize-2' as const, label: 'Height', value: p.heightCm ? `${p.heightCm} cm` : '' },
    { icon: 'bar-chart' as const, label: 'Weight', value: p.weightKg ? `${p.weightKg} kg` : '' },
    { icon: 'map-pin' as const, label: p.homeLocation ? 'Home (pinned)' : 'Home', value: [p.homeLocation?.address, p.city, p.state, p.pincode].filter(Boolean).join(', ') },
    { icon: 'globe' as const, label: 'Language', value: p.language ?? '' },
    { icon: 'phone' as const, label: 'Phone', value: p.phone ?? '' },
    { icon: 'heart' as const, label: 'Emergency contact', value: [p.emergencyContactName, p.emergencyContactPhone].filter(Boolean).join(' · ') },
  ].filter((r) => r.value);

  return (
    <Screen testID="screen-profile" withTabBar={false} header={header} onRefresh={() => profile.refetch()} refreshing={profile.isRefetching}>
      <FadeIn>
        <LinearGradient colors={[c.night, c.night2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.card, shadow.float]}>
          <View style={styles.cardTop}>
            <Avatar label={initials(p.name)} size={52} tone="sun" />
            <View style={{ flex: 1 }}>
              <AppText variant="heading" style={{ color: '#fff' }} numberOfLines={1}>
                {p.name}
              </AppText>
              <AppText variant="caption" style={{ color: 'rgba(255,255,255,0.7)' }}>
                PulseLine ID
              </AppText>
              <PressableScale
                testID="button-copy-pulseid"
                hitSlop={8}
                onPress={async () => {
                  await Clipboard.setStringAsync(p.pulseId);
                  haptic.success();
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }}
              >
                <AppText variant="bodyStrong" style={{ color: c.sun, letterSpacing: 1 }}>
                  {p.pulseId}
                </AppText>
                <Feather name={copied ? 'check' : 'copy'} size={13} color={copied ? c.sun : 'rgba(255,255,255,0.75)'} />
              </PressableScale>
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
        <SectionHeader title="Phone calls" action="History" onAction={() => router.push('/calls')} />
        <PhoneCallPanel showHistoryLink={false} />
      </FadeIn>

      <FadeIn index={2} style={{ gap: space.sm }}>
        <SectionHeader title="Details" action="Edit" onAction={() => router.push('/profile/edit')} />
        <Card style={{ paddingVertical: space.xs }}>
          {rows.length ? (
            rows.map((r, i) =>
              r.label === 'Emergency contact' && p.emergencyContactPhone ? (
                <View key={r.label} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <InfoRow icon={r.icon} label={r.label} value={p.emergencyContactName || p.emergencyContactPhone} last={i === rows.length - 1} />
                  </View>
                  <PressableScale
                    testID="link-call-emergency"
                    onPress={() => Linking.openURL(`tel:${p.emergencyContactPhone}`)}
                    style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center', marginLeft: space.sm }}
                  >
                    <Feather name="phone" size={16} color={c.brandInk} />
                  </PressableScale>
                </View>
              ) : (
                <InfoRow key={r.label} icon={r.icon} label={r.label} value={r.value} last={i === rows.length - 1} />
              ),
            )
          ) : (
            <AppText variant="label" color="ink3" style={{ paddingVertical: space.md }}>
              Add your details so doctors have them in an emergency.
            </AppText>
          )}
        </Card>
      </FadeIn>

      {family.data?.length ? (
        <FadeIn index={3} style={{ gap: space.sm }}>
          <SectionHeader title="Family" action="Manage" onAction={() => router.push('/family')} />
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

      {status.data?.mode === 'test' ? (
        <View testID="badge-test-mode" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Feather name="info" size={13} color={c.ink3} />
          <AppText variant="caption" color="ink3">
            Test mode · v{status.data.version}
          </AppText>
        </View>
      ) : null}

      <Button testID="button-sign-out" label="Sign out" icon="log-out" variant="outline" onPress={signOut} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, padding: space.xl, gap: space.lg, overflow: 'hidden' },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  qr: { padding: 8, backgroundColor: '#fff', borderRadius: 16 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  member: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
});
