/**
 * Records a short voice clip with the mic and reports a 0..1 loudness level
 * for the waveform. Used by the voice assistant and the SOS screen.
 */
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import type { PickedFile } from '@/lib/api';

export function useVoiceRecorder() {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const state = useAudioRecorderState(recorder, 80);
  const [denied, setDenied] = useState(false);

  const start = useCallback(async (): Promise<boolean> => {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setDenied(true);
      return false;
    }
    setDenied(false);
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    return true;
  }, [recorder]);

  const stop = useCallback(async (): Promise<PickedFile | null> => {
    if (!recorder.isRecording) return null;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    const uri = recorder.uri;
    if (!uri) return null;
    return Platform.OS === 'web'
      ? { uri, name: 'voice.webm', mimeType: 'audio/webm' }
      : { uri, name: 'voice.m4a', mimeType: 'audio/mp4' };
  }, [recorder]);

  // Metering is in dB (about -60 quiet to 0 loud). Web has no metering, so we
  // fake a gentle level while recording to keep the waveform alive.
  const m = state.metering;
  const level = !state.isRecording ? 0 : m == null ? 0.35 + Math.random() * 0.35 : Math.max(0.08, Math.min(1, (m + 55) / 50));

  // `metering` is the raw dB value (null on web) used by the call screen to hear when you stop talking.
  return { start, stop, recording: state.isRecording, durationMs: state.durationMillis, level, metering: m ?? null, denied };
}
