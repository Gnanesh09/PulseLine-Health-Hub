/** One record: page images, AI summary, findings, medicines found. */
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useGetRecord } from '@workspace/api-client-react';
import { AppText, Card, ErrorState, FadeIn, Illustration, Pill, Screen, SheetHeader, Skeleton, SkeletonList } from '@/components/ui';
import { StatusPill } from '@/components/records/RecordCard';
import { useColors } from '@/hooks/useColors';
import { findingFlag, recordType, toneColors } from '@/constants/meta';
import { authedImage, errorMessage } from '@/lib/api';
import { fileSize, shortDate } from '@/lib/format';
import { radius, space } from '@/constants/layout';

export default function RecordDetail() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useGetRecord(Number(id), {
    query: {
      refetchInterval: (query) => (query.state.data && (query.state.data.status === 'queued' || query.state.data.status === 'processing') ? 3000 : false),
    },
  });
  const r = q.data;

  if (q.isLoading) {
    return (
      <Screen withTabBar={false} header={<SheetHeader title="Record" />}>
        <Skeleton height={260} radius={radius.xl} />
        <Skeleton width="70%" height={22} />
        <SkeletonList count={3} media={false} />
      </Screen>
    );
  }
  if (q.isError || !r) {
    return (
      <Screen withTabBar={false} header={<SheetHeader title="Record" />}>
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      </Screen>
    );
  }

  const meta = recordType[r.recordType] ?? recordType.other!;
  const tone = toneColors[meta.tone];
  const images = (r.pages ?? []).filter((p) => p.mimeType.startsWith('image/'));
  const reading = r.status === 'queued' || r.status === 'processing';

  return (
    <Screen testID="screen-record" withTabBar={false} header={<SheetHeader title={meta.label} subtitle={shortDate(r.recordDate ?? r.createdAt)} />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {images.length ? (
        <ScrollView horizontal pagingEnabled={false} showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.page }} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.page }}>
          {images.map((p) => (
            <View key={p.id} style={[styles.page, { backgroundColor: c.subtle, width: images.length > 1 ? 240 : 335 }]}>
              <Image source={authedImage(p.url)} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
            </View>
          ))}
        </ScrollView>
      ) : (
        <View style={[styles.noImage, { backgroundColor: tone.bg }]}>
          <Illustration name={meta.art} size={120} />
          <AppText variant="caption" color="ink2">
            {r.fileName} · {fileSize(r.sizeBytes)}
          </AppText>
        </View>
      )}

      <FadeIn style={{ gap: 6 }}>
        <AppText variant="title">{r.title}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Pill label={meta.label} tone="brand" />
          {r.issuer ? <Pill label={r.issuer} icon="home" /> : null}
          <StatusPill status={r.status} />
        </View>
      </FadeIn>

      {reading ? (
        <Card style={styles.reading}>
          <Illustration name="scan" size={56} />
          <View style={{ flex: 1, gap: 4 }}>
            <AppText variant="bodyStrong">The AI is reading this</AppText>
            <AppText variant="caption" color="ink3">
              Summary and findings appear here in a few seconds.
            </AppText>
          </View>
        </Card>
      ) : null}
      {r.status === 'failed' && r.error ? (
        <Card tone="brandSoft">
          <AppText variant="label" color="brandInk">
            {r.error}
          </AppText>
        </Card>
      ) : null}

      {r.aiSummary ? (
        <FadeIn index={1}>
          <Card style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Illustration name="ai" size={30} />
              <AppText variant="heading">Summary</AppText>
            </View>
            <AppText variant="body" color="ink2">
              {r.aiSummary}
            </AppText>
          </Card>
        </FadeIn>
      ) : null}

      {r.findings?.length ? (
        <FadeIn index={2} style={{ gap: space.sm }}>
          <AppText variant="heading">Findings</AppText>
          <Card style={{ paddingVertical: space.xs }}>
            {r.findings.map((f, i) => {
              const fl = f.flag ? findingFlag[f.flag] : undefined;
              return (
                <View key={`${f.label}-${i}`} style={[styles.finding, i < r.findings!.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="bodyStrong">{f.label}</AppText>
                    {f.referenceRange ? (
                      <AppText variant="caption" color="ink3">
                        Normal: {f.referenceRange}
                      </AppText>
                    ) : null}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <AppText variant="bodyStrong">
                      {f.value}
                      {f.unit ? ` ${f.unit}` : ''}
                    </AppText>
                    {fl ? <Pill label={fl.label} tone={fl.tone} /> : null}
                  </View>
                </View>
              );
            })}
          </Card>
        </FadeIn>
      ) : null}

      {r.medicationsDetected?.length ? (
        <FadeIn index={3} style={{ gap: space.sm }}>
          <AppText variant="heading">Medicines found</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {r.medicationsDetected.map((m) => (
              <Pill key={m} label={m} tone="brand" icon="droplet" />
            ))}
          </View>
        </FadeIn>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { height: 320, borderRadius: radius.xl, overflow: 'hidden' },
  noImage: { height: 220, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  reading: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  finding: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
});
