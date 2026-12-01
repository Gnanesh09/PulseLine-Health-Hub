/** Medicines: what you take, when, and who prescribed it. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useListMedications } from '@workspace/api-client-react';
import { AppText, Card, EmptyState, ErrorState, FadeIn, Illustration, Pill, Screen, SectionHeader, SheetHeader, SkeletonList } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { clock } from '@/lib/format';
import { radius, space } from '@/constants/layout';

export default function MedicinesScreen() {
  const c = useColors();
  const q = useListMedications();
  const active = (q.data ?? []).filter((m) => m.active);
  const past = (q.data ?? []).filter((m) => !m.active);
  const tiles = [c.tileRose, c.tileSun, c.tileMint, c.tileSky];

  return (
    <Screen testID="screen-medicines" withTabBar={false} header={<SheetHeader title="Medicines" />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isLoading ? (
        <SkeletonList count={4} />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState art="pills" title="No medicines yet" body="Upload a prescription and the AI adds your medicines and reminders." />
      ) : (
        <>
          <FadeIn>
            <View style={[styles.hero, { backgroundColor: c.tileSun }]}>
              <View style={{ flex: 1, gap: 4 }}>
                <AppText variant="display">{active.length}</AppText>
                <AppText variant="label" color="ink2">
                  {active.length === 1 ? 'medicine you take now' : 'medicines you take now'}
                </AppText>
              </View>
              <Illustration name="pills" size={110} />
            </View>
          </FadeIn>
          {[
            { title: 'Taking now', items: active },
            { title: 'Finished', items: past },
          ]
            .filter((g) => g.items.length)
            .map((g) => (
              <View key={g.title} style={{ gap: space.md }}>
                <SectionHeader title={g.title} />
                {g.items.map((m, i) => (
                  <FadeIn key={m.id} index={i}>
                    <Card style={[styles.med, !m.active && { opacity: 0.65 }]}>
                      <View style={[styles.icon, { backgroundColor: tiles[i % tiles.length] }]}>
                        <Illustration name="pills" size={40} />
                      </View>
                      <View style={{ flex: 1, gap: 4 }}>
                        <AppText variant="bodyStrong">
                          {m.name}
                          {m.dosage ? ` · ${m.dosage}` : ''}
                        </AppText>
                        {m.instructions || m.frequency ? (
                          <AppText variant="caption" color="ink3">
                            {[m.frequency, m.instructions].filter(Boolean).join(' · ')}
                          </AppText>
                        ) : null}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                          {m.times.map((t) => (
                            <Pill key={t} label={clock(t)} icon="clock" tone="brand" />
                          ))}
                          {m.prescribedBy ? <Pill label={m.prescribedBy} icon="user" /> : null}
                        </View>
                      </View>
                    </Card>
                  </FadeIn>
                ))}
              </View>
            ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', padding: space.xl, borderRadius: radius.xl },
  med: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  icon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
