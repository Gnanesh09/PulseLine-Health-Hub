import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import type { HealthRecord } from '@workspace/api-client-react';
import { AppText, Illustration, Pill, PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { recordType, toneColors } from '@/constants/meta';
import { radius, shadow, space } from '@/constants/layout';
import { authedImage } from '@/lib/api';
import { shortDate } from '@/lib/format';

/** Thumbnail of the first page, or the record type's 3D art for PDFs. */
export function RecordThumb({ record, size = 64 }: { record: HealthRecord; size?: number }) {
  const meta = recordType[record.recordType] ?? recordType.other!;
  const tone = toneColors[meta.tone];
  const thumb = record.pages?.find((p) => p.thumbUrl)?.thumbUrl;
  const src = authedImage(thumb);
  return (
    <View style={[styles.thumb, { width: size, height: size, backgroundColor: tone.bg }]}>
      {src ? (
        <Image source={src} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
      ) : (
        <Illustration name={meta.art} size={size * 0.78} />
      )}
    </View>
  );
}

export function StatusPill({ status }: { status: HealthRecord['status'] }) {
  if (status === 'ready') return null;
  if (status === 'failed') return <Pill label="Could not read" tone="brand" icon="alert-circle" />;
  return <Pill label="Reading..." tone="warn" icon="loader" />;
}

export function RecordCard({ record }: { record: HealthRecord }) {
  const c = useColors();
  const meta = recordType[record.recordType] ?? recordType.other!;
  const flagged = (record.findings ?? []).filter((f) => f.flag && f.flag !== 'normal').length;

  return (
    <PressableScale
      testID={`record-${record.id}`}
      onPress={() => router.push(`/records/${record.id}`)}
      scaleTo={0.985}
      style={[styles.card, { backgroundColor: c.surface }, shadow.card]}
    >
      <RecordThumb record={record} />
      <View style={{ flex: 1, gap: 4 }}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {record.title}
        </AppText>
        <AppText variant="caption" color="ink3" numberOfLines={1}>
          {meta.label} · {shortDate(record.recordDate ?? record.createdAt)}
          {record.issuer ? ` · ${record.issuer}` : ''}
        </AppText>
        <View style={styles.pills}>
          <StatusPill status={record.status} />
          {flagged ? <Pill label={`${flagged} to watch`} tone="warn" icon="alert-triangle" /> : null}
          {(record.pageCount ?? 0) > 1 ? <Pill label={`${record.pageCount} pages`} icon="layers" /> : null}
        </View>
      </View>
      <Feather name="chevron-right" size={18} color={c.ink3} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg },
  thumb: { borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
});
