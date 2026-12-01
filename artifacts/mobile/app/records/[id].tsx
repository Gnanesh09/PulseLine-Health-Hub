/** One record: page images, AI summary, findings, medicines found, the text the AI read, and edit tools. */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import {
  addRecordPages,
  getGetPatientHomeQueryKey,
  getGetRecordQueryKey,
  getGetTimelineQueryKey,
  getListRecordsQueryKey,
  useDeleteRecord,
  useDeleteRecordPage,
  useGetRecord,
  useReanalyzeRecord,
} from '@workspace/api-client-react';
import { AppText, Card, ErrorState, FadeIn, Illustration, Pill, PressableScale, Screen, SheetHeader, Skeleton, SkeletonList } from '@/components/ui';
import { StatusPill } from '@/components/records/RecordCard';
import { useColors } from '@/hooks/useColors';
import { findingFlag, recordType, toneColors } from '@/constants/meta';
import { authedImage, errorMessage, toUploadBlob } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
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
  const rid = Number(id);
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showText, setShowText] = useState(false);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: getGetRecordQueryKey(rid) });
    qc.invalidateQueries({ queryKey: getListRecordsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
    qc.invalidateQueries({ queryKey: getGetTimelineQueryKey() });
  };
  const onError = (e: unknown) => {
    haptic.error();
    setErr(errorMessage(e));
  };
  const reanalyze = useReanalyzeRecord({ mutation: { onSuccess: refresh, onError } });
  const delPage = useDeleteRecordPage({ mutation: { onSuccess: refresh, onError } });
  const del = useDeleteRecord({
    mutation: {
      onSuccess: () => {
        refresh();
        router.back();
      },
      onError,
    },
  });

  const addPages = async () => {
    setErr(null);
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 10, quality: 0.8 });
    if (res.canceled || !res.assets.length) return;
    setBusy('pages');
    try {
      const files = await Promise.all(
        res.assets.map((a, i) => toUploadBlob({ uri: a.uri, name: a.fileName ?? `page-${i + 1}.jpg`, mimeType: a.mimeType ?? 'image/jpeg' })),
      );
      await addRecordPages(rid, { files });
      haptic.success();
      refresh();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(null);
    }
  };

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
              {(r.pages?.length ?? 0) > 1 ? (
                <PressableScale
                  testID={`button-delete-page-${p.id}`}
                  onPress={async () => {
                    if (await confirm('Remove this page?', 'The AI will read the record again without it.', 'Remove')) delPage.mutate({ id: rid, pageId: p.id });
                  }}
                  style={[styles.pageX, { backgroundColor: 'rgba(0,0,0,0.55)' }]}
                >
                  <Feather name="x" size={15} color="#fff" />
                </PressableScale>
              ) : null}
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

      <View style={styles.tools}>
        <Tool testID="button-edit-record" icon="edit-3" label="Edit" onPress={() => router.push({ pathname: '/records/edit', params: { id: String(rid) } })} />
        <Tool testID="button-add-pages" icon="plus" label="Add pages" busy={busy === 'pages'} onPress={addPages} />
        <Tool testID="button-reanalyze" icon="refresh-cw" label="Read again" busy={reanalyze.isPending} disabled={reading} onPress={() => reanalyze.mutate({ id: rid })} />
        <Tool
          testID="button-delete-record"
          icon="trash-2"
          label="Delete"
          danger
          busy={del.isPending}
          onPress={async () => {
            if (await confirm('Delete this record?', 'Its pages, summary and findings will be removed for good.')) del.mutate({ id: rid });
          }}
        />
      </View>
      {err ? (
        <AppText variant="label" color="brandInk">
          {err}
        </AppText>
      ) : null}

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

      {r.extractedText?.trim() ? (
        <FadeIn index={4} style={{ gap: space.sm }}>
          <PressableScale testID="button-toggle-ocr" haptics={false} scaleTo={0.99} onPress={() => setShowText((s) => !s)} style={styles.ocrHead}>
            <AppText variant="heading" style={{ flex: 1 }}>
              Text the AI read
            </AppText>
            <Feather name={showText ? 'chevron-up' : 'chevron-down'} size={18} color={c.ink3} />
          </PressableScale>
          {showText ? (
            <Card>
              <AppText variant="caption" color="ink2" selectable>
                {r.extractedText.trim()}
              </AppText>
            </Card>
          ) : null}
        </FadeIn>
      ) : null}
    </Screen>
  );
}

function Tool({
  icon,
  label,
  onPress,
  busy,
  disabled,
  danger,
  testID,
}: {
  icon: React.ComponentProps<typeof Feather>['name'];
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  danger?: boolean;
  testID: string;
}) {
  const c = useColors();
  const off = busy || disabled;
  return (
    <PressableScale testID={testID} onPress={off ? undefined : onPress} style={[styles.tool, { backgroundColor: danger ? c.brandSoft : c.surface, opacity: off ? 0.5 : 1 }]}>
      <Feather name={busy ? 'loader' : icon} size={17} color={danger ? c.brandInk : c.ink} />
      <AppText variant="caption" weight="semibold" color={danger ? 'brandInk' : 'ink'}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  page: { height: 320, borderRadius: radius.xl, overflow: 'hidden' },
  pageX: { position: 'absolute', top: 10, right: 10, width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', gap: space.sm },
  tool: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 12, borderRadius: radius.md },
  ocrHead: { flexDirection: 'row', alignItems: 'center' },
  noImage: { height: 220, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  reading: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  finding: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
});
