/** Fix a record's name, type, date or hospital. */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { getGetRecordQueryKey, getGetTimelineQueryKey, getListRecordsQueryKey, useGetRecord, useUpdateRecord, type RecordType } from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { AppText, Button, Chip, Field, SheetHeader, SkeletonList, useBottomInset, useTopInset } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { RECORD_TYPES, recordType } from '@/constants/meta';
import { space } from '@/constants/layout';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default function EditRecord() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const rid = Number(id);
  const rec = useGetRecord(rid);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<RecordType>('other');
  const [date, setDate] = useState('');
  const [issuer, setIssuer] = useState('');

  useEffect(() => {
    const r = rec.data;
    if (!r) return;
    setTitle(r.title);
    setType(r.recordType);
    setDate(r.recordDate ?? '');
    setIssuer(r.issuer ?? '');
  }, [rec.data]);

  const save = useUpdateRecord({
    mutation: {
      onSuccess: () => {
        haptic.success();
        qc.invalidateQueries({ queryKey: getGetRecordQueryKey(rid) });
        qc.invalidateQueries({ queryKey: getListRecordsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetTimelineQueryKey() });
        router.back();
      },
      onError: () => haptic.error(),
    },
  });
  const badDate = !!date.trim() && !DATE.test(date.trim());

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.canvas }}
      contentContainerStyle={{ paddingTop: top + space.sm, paddingBottom: bottom, paddingHorizontal: space.page, gap: space.lg }}
      keyboardShouldPersistTaps="handled"
      bottomOffset={40}
    >
      <SheetHeader title="Edit record" mode="close" />
      {rec.isLoading ? (
        <SkeletonList count={4} media={false} />
      ) : (
        <>
          <Field testID="input-record-title" label="Name" icon="file-text" value={title} onChangeText={setTitle} />
          <View style={{ gap: space.sm }}>
            <AppText variant="label" color="ink2">
              Type
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {RECORD_TYPES.map((t) => (
                <Chip key={t} label={recordType[t]!.label} active={type === t} onPress={() => setType(t as RecordType)} testID={`chip-type-${t}`} />
              ))}
            </View>
          </View>
          <Field
            testID="input-record-date"
            label="Date"
            icon="calendar"
            value={date}
            onChangeText={setDate}
            placeholder="YYYY-MM-DD"
            error={badDate ? 'Use the format 2025-03-14' : null}
          />
          <Field testID="input-record-issuer" label="Hospital or lab" icon="home" value={issuer} onChangeText={setIssuer} placeholder="e.g. Apollo Diagnostics" />
          {save.isError ? (
            <AppText variant="label" color="brandInk">
              {errorMessage(save.error)}
            </AppText>
          ) : null}
          <Button
            testID="button-save-record"
            label="Save"
            loading={save.isPending}
            disabled={!title.trim() || badDate}
            onPress={() =>
              save.mutate({
                id: rid,
                data: { title: title.trim(), recordType: type, recordDate: date.trim() || null, issuer: issuer.trim() || null },
              })
            }
          />
        </>
      )}
    </KeyboardAwareScrollViewCompat>
  );
}
