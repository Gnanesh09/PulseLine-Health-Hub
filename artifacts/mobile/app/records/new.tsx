/** Upload sheet: take photos or pick files, name it, choose a type, upload. */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { getGetPatientHomeQueryKey, getGetTimelineQueryKey, getListRecordsQueryKey, uploadRecord, type RecordType } from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { AppText, Button, Chip, Field, Illustration, PressableScale, SheetHeader, useBottomInset, useTopInset } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { RECORD_TYPES, recordType } from '@/constants/meta';
import { errorMessage, toUploadBlob, type PickedFile } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { radius, space } from '@/constants/layout';

const MAX_FILES = 10;

export default function NewRecord() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const qc = useQueryClient();
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<RecordType | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = (assets: ImagePicker.ImagePickerAsset[]) => {
    const picked = assets.map((a, i) => ({
      uri: a.uri,
      name: a.fileName ?? `page-${Date.now()}-${i}.jpg`,
      mimeType: a.mimeType ?? 'image/jpeg',
    }));
    setFiles((prev) => [...prev, ...picked].slice(0, MAX_FILES));
    haptic.tap();
  };

  async function fromCamera() {
    setError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError('Camera access is off. You can still choose photos from your gallery.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!res.canceled) add(res.assets);
  }

  async function fromLibrary() {
    setError(null);
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_FILES - files.length,
      quality: 0.8,
    });
    if (!res.canceled) add(res.assets);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const blobs = await Promise.all(files.map(toUploadBlob));
      const rec = await uploadRecord({ files: blobs, ...(title.trim() ? { title: title.trim() } : {}), ...(type ? { recordType: type } : {}) });
      haptic.success();
      qc.invalidateQueries({ queryKey: getListRecordsQueryKey() });
      qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
      qc.invalidateQueries({ queryKey: getGetTimelineQueryKey() });
      router.replace(`/records/${rec.id}`);
    } catch (e) {
      haptic.error();
      setError(errorMessage(e, 'Upload failed. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.canvas }}
      contentContainerStyle={{ paddingTop: top + space.sm, paddingBottom: bottom, paddingHorizontal: space.page, gap: space.xl }}
      keyboardShouldPersistTaps="handled"
    >
      <SheetHeader title="Add a report" mode="close" />

      {files.length === 0 ? (
        <View style={[styles.drop, { backgroundColor: c.tileSky }]}>
          <Illustration name="records" size={120} />
          <AppText variant="heading" align="center">
            Photo of a report or prescription
          </AppText>
          <AppText variant="label" color="ink2" align="center">
            Up to {MAX_FILES} pages. The AI reads it and adds it to your Pulse Line.
          </AppText>
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.page }} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.page }}>
          {files.map((f, i) => (
            <Animated.View key={f.uri} entering={FadeIn} exiting={FadeOut} layout={LinearTransition} style={[styles.thumb, { backgroundColor: c.subtle }]}>
              <Image source={{ uri: f.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              <View style={[styles.pageNo, { backgroundColor: c.night }]}>
                <AppText variant="caption" style={{ color: '#fff' }}>
                  {i + 1}
                </AppText>
              </View>
              <PressableScale testID={`remove-file-${i}`} onPress={() => setFiles((p) => p.filter((x) => x.uri !== f.uri))} style={[styles.remove, { backgroundColor: c.surface }]}>
                <Feather name="x" size={14} color={c.ink} />
              </PressableScale>
            </Animated.View>
          ))}
        </ScrollView>
      )}

      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Button testID="button-camera" label="Camera" icon="camera" variant="dark" size="md" style={{ flex: 1 }} onPress={fromCamera} disabled={files.length >= MAX_FILES} />
        <Button testID="button-gallery" label="Gallery" icon="image" variant="outline" size="md" style={{ flex: 1 }} onPress={fromLibrary} disabled={files.length >= MAX_FILES} />
      </View>

      <Field testID="input-title" label="Name (optional)" icon="edit-3" value={title} onChangeText={setTitle} placeholder="e.g. Blood test, March" />

      <View style={{ gap: space.sm }}>
        <AppText variant="label" color="ink2">
          Type (optional, the AI can guess)
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {RECORD_TYPES.map((t) => (
            <Chip key={t} label={recordType[t]!.label} active={type === t} onPress={() => setType(type === t ? null : (t as RecordType))} testID={`chip-new-type-${t}`} />
          ))}
        </View>
      </View>

      {error ? (
        <AppText variant="label" color="brandInk">
          {error}
        </AppText>
      ) : null}

      <Button
        testID="button-upload-submit"
        label={files.length ? `Upload ${files.length} ${files.length === 1 ? 'page' : 'pages'}` : 'Add a photo first'}
        icon="upload"
        loading={busy}
        disabled={!files.length}
        onPress={submit}
      />
    </KeyboardAwareScrollViewCompat>
  );
}

const styles = StyleSheet.create({
  drop: { borderRadius: radius.xl, padding: space.xl, alignItems: 'center', gap: space.sm },
  thumb: { width: 150, height: 200, borderRadius: radius.lg, overflow: 'hidden' },
  pageNo: { position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  remove: { position: 'absolute', right: 8, top: 8, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
});
