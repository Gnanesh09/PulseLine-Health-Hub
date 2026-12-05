/** Care tab: requests to hospitals, booked visits, past visits and hospitals near you. */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useListMyAppointments, useListMyCareRequests, useListMyVisits, useListNearbyHospitals } from '@workspace/api-client-react';
import { AppText, Button, Card, Chip, EmptyState, ErrorState, FadeIn, IconButton, Illustration, Pill, PressableScale, Screen, SectionHeader, Skeleton, SkeletonList } from '@/components/ui';
import { HospitalCard } from '@/components/care/HospitalCard';
import { AppointmentCard } from '@/components/care/AppointmentCard';
import { useDeviceLocation } from '@/hooks/useDeviceLocation';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { shortDate } from '@/lib/format';
import { urgency } from '@/constants/meta';
import { radius, space } from '@/constants/layout';

export default function CareScreen() {
  const c = useColors();
  const loc = useDeviceLocation();
  const waitingForGps = loc.status === 'idle' || loc.status === 'asking';
  const hospitals = useListNearbyHospitals(loc.coords ?? undefined, { query: { enabled: !waitingForGps } });
  const appts = useListMyAppointments();
  const reqs = useListMyCareRequests();
  const visits = useListMyVisits();
  const [tab, setTab] = useState<'requests' | 'visits'>('requests');
  const [allReqs, setAllReqs] = useState(false);
  const shownReqs = allReqs ? (reqs.data ?? []) : (reqs.data ?? []).slice(0, 4);
  const newRequest = () => router.push('/care/request');
  const upcoming = (appts.data ?? [])
    .filter((a) => new Date(a.startsAt).getTime() > Date.now() - 3600_000 && a.status !== 'cancelled' && a.status !== 'declined')
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  const source = hospitals.data?.locationSource;
  const where =
    source === 'gps'
      ? 'Distances from where you are now'
      : source === 'home'
        ? 'Distances from your home pin'
        : source === 'profile'
          ? 'Distances from your last known location'
          : source === 'city'
            ? 'Distances from your city centre'
            : 'Hospitals on PulseLine';

  return (
    <Screen
      testID="screen-care"
      title="Care"
      subtitle="Visits and hospitals"
      right={<IconButton testID="button-new-care" icon="plus" tone="brand" onPress={newRequest} />}
      onRefresh={() => {
        hospitals.refetch();
        appts.refetch();
        reqs.refetch();
        visits.refetch();
      }}
      refreshing={hospitals.isRefetching || appts.isRefetching || reqs.isRefetching}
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

      <SectionHeader title="Your care" />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Chip label="Requests" active={tab === 'requests'} onPress={() => setTab('requests')} testID="tab-care-requests" />
        <Chip label="Past visits" active={tab === 'visits'} onPress={() => setTab('visits')} testID="tab-care-visits" />
      </View>
      {tab === 'requests' ? (
        reqs.isLoading ? (
          <SkeletonList count={2} />
        ) : !reqs.data?.length ? (
          <Card style={{ gap: space.md }}>
            <AppText variant="label" color="ink2">
              Not feeling well? Tell a hospital what is happening. The AI checks how urgent it is first.
            </AppText>
            <Button testID="button-empty-new-care" label="Ask a hospital" icon="send" size="sm" onPress={newRequest} />
          </Card>
        ) : (
          <Card style={{ paddingVertical: space.xs }}>
            {shownReqs.map((r, i) => {
              const u = r.triage ? urgency[r.triage.urgency] : undefined;
              return (
                <View key={r.id} testID={`card-care-${r.id}`} style={[styles.row, i < shownReqs.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="bodyStrong" numberOfLines={2}>
                      {r.message}
                    </AppText>
                    <AppText variant="caption" color="ink3" numberOfLines={1}>
                      {[r.organizationName || 'Any hospital', CARE_STATUS[r.status] ?? r.status, shortDate(r.createdAt)].join(' · ')}
                    </AppText>
                    {r.triage?.recommendedAction ? (
                      <AppText variant="caption" color="ink2" numberOfLines={2}>
                        {r.triage.recommendedAction}
                      </AppText>
                    ) : null}
                  </View>
                  {u ? <Pill label={u.label} tone={u.tone === 'sun' ? 'warn' : u.tone} /> : null}
                </View>
              );
            })}
            {reqs.data.length > 4 ? (
              <PressableScale testID="button-toggle-requests" scaleTo={0.99} onPress={() => setAllReqs((v) => !v)} style={{ paddingVertical: 12, alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>
                <AppText variant="label" weight="semibold" color="brandInk">
                  {allReqs ? 'Show less' : `Show all ${reqs.data.length}`}
                </AppText>
              </PressableScale>
            ) : null}
          </Card>
        )
      ) : visits.isLoading ? (
        <SkeletonList count={2} />
      ) : !visits.data?.length ? (
        <View style={[styles.none, { backgroundColor: c.surface }]}>
          <Illustration name="care" size={48} />
          <AppText variant="label" color="ink2" style={{ flex: 1 }}>
            No hospital visits yet. When a doctor sees you, the visit summary shows up here.
          </AppText>
        </View>
      ) : (
        <Card style={{ paddingVertical: space.xs }}>
          {visits.data.map((v, i) => (
            <View key={v.id} testID={`card-visit-${v.id}`} style={[styles.row, i < visits.data!.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {v.organizationName}
                </AppText>
                <AppText variant="caption" color="ink3" numberOfLines={1}>
                  {[v.doctorName, v.diagnosis, shortDate(v.closedAt || v.openedAt)].filter(Boolean).join(' · ')}
                </AppText>
                {v.closingSummary || v.followUp ? (
                  <AppText variant="caption" color="ink2" numberOfLines={3}>
                    {v.closingSummary || `Follow-up: ${v.followUp}`}
                  </AppText>
                ) : null}
                {v.prescriptions?.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                    {v.prescriptions.slice(0, 4).map((p) => (
                      <Pill key={p} label={p} icon="droplet" tone="brand" />
                    ))}
                  </View>
                ) : null}
              </View>
              <Pill label={v.status === 'open' ? 'In progress' : 'Done'} tone={v.status === 'open' ? 'info' : 'neutral'} />
            </View>
          ))}
        </Card>
      )}

      <View style={{ gap: 2 }}>
        <SectionHeader title="Hospitals near you" />
        {!waitingForGps && hospitals.data ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText variant="caption" color="ink3">
              {where}
            </AppText>
            {source !== 'gps' ? (
              <PressableScale testID="button-use-location" onPress={() => loc.request()} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Feather name="navigation" size={12} color={c.brandInk} />
                <AppText variant="caption" weight="semibold" color="brandInk">
                  Use my location
                </AppText>
              </PressableScale>
            ) : null}
          </View>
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
        <EmptyState art="care" title="No hospitals found" body="Set your home location on your profile so we can find hospitals near you." />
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

const CARE_STATUS: Record<string, string> = { new: 'Sent', acknowledged: 'Seen by hospital', scheduled: 'Visit booked', resolved: 'Resolved', escalated: 'Escalated' };

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: 12 },
  sos: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg },
  none: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg },
});
