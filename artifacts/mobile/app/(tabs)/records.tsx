/** Records tab: every uploaded report, filterable by type, with an upload button. */
import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useListRecords, type HealthRecord } from '@workspace/api-client-react';
import { Chip, EmptyState, ErrorState, FadeIn, IconButton, Screen, SkeletonList } from '@/components/ui';
import { RecordCard } from '@/components/records/RecordCard';
import { RECORD_TYPES, recordType } from '@/constants/meta';
import { errorMessage } from '@/lib/api';
import { space } from '@/constants/layout';

export default function RecordsScreen() {
  const [filter, setFilter] = useState<string | null>(null);
  const q = useListRecords({
    query: {
      // Keep polling while the AI is still reading a new upload.
      refetchInterval: (query) => ((query.state.data ?? []).some((r: HealthRecord) => r.status === 'queued' || r.status === 'processing') ? 4000 : false),
    },
  });
  const records = q.data ?? [];
  const types = useMemo(() => RECORD_TYPES.filter((t) => records.some((r) => r.recordType === t)), [records]);
  const shown = filter ? records.filter((r) => r.recordType === filter) : records;

  return (
    <Screen
      testID="screen-records"
      title="Records"
      subtitle={records.length ? `${records.length} saved` : 'Reports and prescriptions'}
      right={<IconButton testID="button-upload" icon="plus" tone="brand" onPress={() => router.push('/records/new')} />}
      onRefresh={() => q.refetch()}
      refreshing={q.isRefetching}
    >
      {types.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }} style={{ marginHorizontal: -space.page }}>
          <View style={{ width: space.page - space.sm }} />
          <Chip label="All" active={!filter} onPress={() => setFilter(null)} testID="chip-type-all" />
          {types.map((t) => (
            <Chip key={t} label={recordType[t]!.label} active={filter === t} onPress={() => setFilter(t)} testID={`chip-type-${t}`} />
          ))}
          <View style={{ width: space.page - space.sm }} />
        </ScrollView>
      ) : null}

      {q.isLoading ? (
        <SkeletonList count={6} />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : !shown.length ? (
        <EmptyState
          art="records"
          title="No reports yet"
          body="Take a photo of a prescription or lab report. The AI reads it and adds it to your Pulse Line."
          action="Add a report"
          onAction={() => router.push('/records/new')}
        />
      ) : (
        <View style={{ gap: space.md }}>
          {shown.map((r, i) => (
            <FadeIn key={r.id} index={i}>
              <RecordCard record={r} />
            </FadeIn>
          ))}
        </View>
      )}
    </Screen>
  );
}
