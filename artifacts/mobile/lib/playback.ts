/** Plays the AI's spoken reply (base64 audio from the API). */
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';

let current: AudioPlayer | null = null;

export function stopReply() {
  try {
    current?.remove();
  } catch {
    // already released
  }
  current = null;
}

export async function playReply(base64: string, mime = 'audio/mpeg', onEnd?: () => void): Promise<void> {
  stopReply();
  let uri: string;
  if (Platform.OS === 'web') {
    uri = `data:${mime};base64,${base64}`;
  } else {
    const ext = mime.includes('wav') ? 'wav' : 'mp3';
    const file = new File(Paths.cache, `reply-${Date.now()}.${ext}`);
    await file.write(base64, { encoding: 'base64' });
    uri = file.uri;
  }
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
  const player = createAudioPlayer(uri);
  current = player;
  const sub = player.addListener('playbackStatusUpdate', (s) => {
    if (s.didJustFinish) {
      sub.remove();
      onEnd?.();
    }
  });
  player.play();
}
