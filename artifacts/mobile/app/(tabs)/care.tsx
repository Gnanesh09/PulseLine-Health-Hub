/** Care tab: upcoming visits and hospitals near you. */
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useListMyAppointments, useListNearbyHospitals } from '@workspace/api-client-react';
import { AppText, EmptyState, ErrorState, FadeIn, Illustration, PressableScale, Screen, SectionHeader, Skeleton, SkeletonList } from '@/components/ui';
import { HospitalCard } from '@/components/care/HospitalCard';
import { AppointmentCard } from '@/components/care/AppointmentCard';
import { useDeviceLocation } from '@/hooks/useDeviceLocation';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { radius, space } from '@/constants/layout';

export default function CareScreen() {
  const c = useColors();
  const loc = useDeviceLocation();
  const waitingForGps = loc.status === 'idle' || loc.status === 'asking';
  const hospitals = useListNearbyHospitals(loc.coords ?? undefined, { query: { enabled: !waitingForGps } });
  const appts = useListMyAppointments();
  const upcoming = (appts.data ?? [])
    .filter((a) => new Date(a.startsAt).getTime() > Date.now() - 3600_000 && a.status !== 'cancelled' && a.status !== 'declined')
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  const source = hospitals.data?.locationSource;
  const where =
    source === 'gps' ? 'Sorted by distance from you' : source === 'profile' || source === 'city' ? 'Near the city on your profile' : 'Hospitals on PulseLine';

  return (
    <Screen
      testID="screen-care"
      title="Care"
      subtitle="Visits and hospitals"
      onRefresh={() => {
        hospitals.refetch();
        appts.refetch();
      }}
      refreshing={hospitals.isRefetching || appts.isRefetching}
    >
      <FadeIn>
        <PressableScale testID="card-sos-care" onPress={() => router.push('/sos')} style={[styles.sos, { backgroundColor: c.brandSoft }]}>
          <Illustration name="sos" size={56} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong" color="brandInk">
              Emergency? Send SOS
            </AppText>
            <AppText variant="caption" color="ink2">
              Nearby hospitals get your health card at once.
            </AppText>
          </View>
          <Feather name="chevron-right" size={18} color={c.brandInk} />
        </PressableScale>
      </FadeIn>

      <SectionHeader title="Upcoming visits" />
      {appts.isLoading ? (
        <SkeletonList count={1} />
      ) : upcoming.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.page }} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.page }}>
          {upcoming.map((a) => (
            <View key={a.id} style={{ width: 280 }}>
              <AppointmentCard appt={a} />
            </View>
          ))}
        </ScrollView>
      ) : (
        <View style={[styles.none, { backgroundColor: c.surface }]}>
          <Illustration name="calendar" size={48} />
          <AppText variant="label" color="ink2" style={{ flex: 1 }}>
            No visits booked. Pick a hospital below to book one.
          </AppText>
        </View>
      )}

      <View style={{ gap: 2 }}>
        <SectionHeader title="Hospitals near you" />
        {!waitingForGps && hospitals.data ? (
          <AppText variant="caption" color="ink3">
            {where}
          </AppText>
        ) : null}
      </View>
      {waitingForGps || hospitals.isLoading ? (
        <View style={{ gap: space.md }}>
          <Skeleton height={150} radius={radius.lg} />
          <Skeleton height={150} radius={radius.lg} />
        </View>
      ) : hospitals.isError ? (
        <ErrorState message={errorMessage(hospitals.error)} onRetry={() => hospitals.refetch()} />
      ) : !hospitals.data?.hospitals.length ? (
        <EmptyState art="care" title="No hospitals found" body="Add your city on your profile so we can find hospitals near you." />
      ) : (
        <View style={{ gap: space.md }}>
          {hospitals.data.hospitals.map((h, i) => (
            <FadeIn key={h.id} index={i}>
              <HospitalCard hospital={h} index={i} />
            </FadeIn>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sos: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg },
  none: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg },
});
