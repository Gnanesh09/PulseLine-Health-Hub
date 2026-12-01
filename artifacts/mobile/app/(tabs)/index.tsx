/** Home: greeting, Pulse Line hero, week strip + day plan, quick actions, SOS, then the admin-ordered sections. */
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useGetPatientHome, useGetUiConfig, useListSchedule } from '@workspace/api-client-react';
import { AppText, ErrorState, FadeIn, PressableScale, Screen, SectionHeader, Skeleton, SkeletonHero, SkeletonList } from '@/components/ui';
import { HomeHeader } from '@/components/home/HomeHeader';
import { HeroCard } from '@/components/home/HeroCard';
import { WeekStrip } from '@/components/home/WeekStrip';
import { DaySchedule } from '@/components/home/DaySchedule';
import { QuickActions } from '@/components/home/QuickActions';
import { SosCard } from '@/components/home/SosCard';
import { RecentPulse } from '@/components/home/RecentPulse';
import { HomeSections } from '@/components/home/HomeSections';
import { useColors } from '@/hooks/useColors';
import { sameDay, relativeDay } from '@/lib/format';
import { errorMessage } from '@/lib/api';
import { space } from '@/constants/layout';

export default function Home() {
  const c = useColors();
  const home = useGetPatientHome();
  const cfg = useGetUiConfig('patient_home');
  const schedule = useListSchedule({ range: 'all' });
  const [day, setDay] = useState(() => new Date());

  const busyDays = useMemo(() => new Set((schedule.data ?? []).map((s) => new Date(s.dueAt).toDateString())), [schedule.data]);
  const dayItems = useMemo(
    () =>
      (schedule.data ?? [])
        .filter((s) => sameDay(new Date(s.dueAt), day))
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    [schedule.data, day],
  );

  const refresh = () => {
    home.refetch();
    schedule.refetch();
    cfg.refetch();
  };

  if (home.isLoading) return <HomeSkeleton />;
  if (home.isError || !home.data) {
    return (
      <Screen>
        <ErrorState message={errorMessage(home.error)} onRetry={refresh} />
      </Screen>
    );
  }

  const h = home.data;
  return (
    <Screen testID="screen-home" onRefresh={refresh} refreshing={home.isRefetching} header={<HomeHeader name={h.profile.name} nudges={h.openNudges} />}>
      <FadeIn index={1}>
        <HeroCard stats={h.stats} pulseId={h.profile.pulseId} />
      </FadeIn>

      <FadeIn index={2} style={{ gap: space.md }}>
        <SectionHeader title={relativeDay(day) === 'Today' ? "Today's plan" : `Plan for ${relativeDay(day).toLowerCase()}`} action="Medicines" onAction={() => router.push('/medicines')} />
        <WeekStrip selected={day} onSelect={setDay} busyDays={busyDays} />
        {schedule.isLoading ? <SkeletonList count={2} /> : <DaySchedule items={dayItems} day={day} />}
        <PressableScale
          testID="button-add-schedule"
          scaleTo={0.98}
          onPress={() => router.push({ pathname: '/schedule-new', params: { date: day.toISOString() } })}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: c.lineStrong }}
        >
          <Feather name="plus" size={16} color={c.ink2} />
          <AppText variant="label" weight="semibold" color="ink2">
            Add to plan
          </AppText>
        </PressableScale>
      </FadeIn>

      <FadeIn index={3} style={{ gap: space.md }}>
        <SectionHeader title="Quick actions" />
        <QuickActions />
      </FadeIn>

      <FadeIn index={4}>
        <SosCard />
      </FadeIn>

      {h.recentEvents?.length ? (
        <FadeIn index={5} style={{ gap: space.md }}>
          <SectionHeader title="Recently on your line" action="See all" onAction={() => router.push('/timeline')} />
          <RecentPulse events={h.recentEvents.slice(0, 3)} />
        </FadeIn>
      ) : null}

      <HomeSections home={h} sections={cfg.data?.sections} />
    </Screen>
  );
}

function HomeSkeleton() {
  return (
    <Screen
      header={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Skeleton width={48} height={48} radius={24} />
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton width={110} height={11} />
            <Skeleton width={200} height={22} />
          </View>
          <Skeleton width={44} height={44} radius={22} />
        </View>
      }
    >
      <SkeletonHero height={200} />
      <Skeleton width={140} height={18} />
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {Array.from({ length: 7 }).map((_, i) => (
          <Skeleton key={i} height={64} radius={32} style={{ flex: 1 }} width={undefined} />
        ))}
      </View>
      <SkeletonList count={2} />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Skeleton height={140} radius={22} style={{ flex: 1 }} width={undefined} />
        <Skeleton height={140} radius={22} style={{ flex: 1 }} width={undefined} />
      </View>
    </Screen>
  );
}
