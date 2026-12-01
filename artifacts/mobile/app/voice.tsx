/**
 * Voice assistant: tap the mic, speak, tap again. The reply is shown and
 * spoken out loud. The turn is also added to the Ask chat.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withTiming, Easing } from 'react-native-reanimated';
import { aiVoiceTurn, type AiTurn } from '@workspace/api-client-react';
import { AppText, Button, IconButton, Illustration, KeyMissingNote, PressableScale, useBottomInset, useTopInset } from '@/components/ui';
import { Waveform } from '@/components/ai/Waveform';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { useChat } from '@/providers/ChatProvider';
import { useColors } from '@/hooks/useColors';
import { errorMessage, toUploadBlob } from '@/lib/api';
import { playReply, stopReply } from '@/lib/playback';
import { haptic } from '@/lib/haptics';
import { space } from '@/constants/layout';

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'done';

const HEADLINE: Record<Phase, string> = {
  idle: 'Tap the mic and speak',
  listening: 'Listening...',
  thinking: 'Thinking...',
  speaking: 'Speaking',
  done: 'Tap to ask again',
};

export default function VoiceScreen() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const rec = useVoiceRecorder();
  const { conversationId, addVoiceTurn } = useChat();
  const [phase, setPhase] = useState<Phase>('idle');
  const [turn, setTurn] = useState<AiTurn | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => stopReply(), []);

  const ring = useSharedValue(0);
  useEffect(() => {
    ring.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false);
  }, [ring]);
  const ringStyle = useAnimatedStyle(() => ({ opacity: phase === 'listening' ? 1 - ring.value : 0, transform: [{ scale: 1 + ring.value * 0.7 }] }));

  async function toggle() {
    setError(null);
    if (phase === 'listening') {
      haptic.press();
      const file = await rec.stop();
      if (!file) {
        setPhase('idle');
        return;
      }
      setPhase('thinking');
      try {
        const audio = await toUploadBlob(file);
        const t = await aiVoiceTurn({ audio, conversationId, speak: true });
        setTurn(t);
        addVoiceTurn(t);
        if (t.audioBase64) {
          setPhase('speaking');
          await playReply(t.audioBase64, t.audioMime ?? 'audio/mpeg', () => setPhase('done'));
        } else setPhase('done');
      } catch (e) {
        haptic.error();
        setError(errorMessage(e, 'I could not hear that. Please try again.'));
        setPhase('idle');
      }
      return;
    }
    stopReply();
    setTurn(null);
    const ok = await rec.start().catch(() => false);
    if (ok) {
      haptic.heavy();
      setPhase('listening');
    } else setError('Microphone access is off. Allow it in Settings to talk to PulseLine.');
  }

  const listening = phase === 'listening';
  return (
    <LinearGradient colors={[c.canvas, c.tileRose]} style={[styles.fill, { paddingTop: top + space.sm, paddingBottom: bottom }]}>
      <View style={styles.header}>
        <IconButton testID="button-close-voice" icon="x" onPress={() => router.back()} />
        <AppText variant="label" color="ink3">
          Voice assistant
        </AppText>
        <IconButton icon="message-circle" onPress={() => router.replace('/ai')} />
      </View>

      <View style={styles.center}>
        <Animated.View key={phase} entering={FadeIn.duration(250)}>
          <AppText variant="display" align="center">
            {HEADLINE[phase]}
          </AppText>
        </Animated.View>

        {phase === 'idle' && !turn ? (
          <Animated.View entering={FadeInDown.duration(400)} style={{ alignItems: 'center', gap: space.md }}>
            <Illustration name="ai" size={170} />
            <AppText variant="body" color="ink2" align="center" style={{ maxWidth: 280 }}>
              Ask about a report, a medicine, or how you feel today.
            </AppText>
          </Animated.View>
        ) : null}

        {listening || phase === 'thinking' ? (
          <Waveform level={rec.level} idle={phase === 'thinking'} color={c.brand} height={110} />
        ) : null}

        {turn && (phase === 'speaking' || phase === 'done') ? (
          <Animated.View entering={FadeInDown.duration(350)} style={[styles.reply, { backgroundColor: c.surface }]}>
            {turn.transcript ? (
              <AppText variant="label" color="ink3">
                You said: {turn.transcript}
              </AppText>
            ) : null}
            <AppText variant="body">{turn.reply}</AppText>
            {phase === 'speaking' ? <Waveform level={0.5} idle color={c.sun} height={28} /> : null}
          </Animated.View>
        ) : null}

        {turn?.keyMissing?.length ? <KeyMissingNote keys={turn.keyMissing} /> : null}
        {error ? (
          <AppText variant="label" color="brandInk" align="center">
            {error}
          </AppText>
        ) : null}
      </View>

      <View style={styles.footer}>
        {phase === 'done' && turn?.suggestions?.length ? (
          <Button label="Continue in chat" variant="outline" size="md" icon="message-circle" onPress={() => router.replace('/ai')} />
        ) : null}
        <View style={styles.micWrap}>
          <Animated.View style={[styles.ring, { borderColor: c.brand }, ringStyle]} />
          <PressableScale
            testID="button-mic"
            haptics={false}
            disabled={phase === 'thinking'}
            onPress={toggle}
            scaleTo={0.9}
            style={[styles.mic, { backgroundColor: listening ? c.night : c.brand }]}
          >
            <Feather name={listening ? 'square' : 'mic'} size={30} color="#fff" />
          </PressableScale>
        </View>
        <AppText variant="caption" color="ink3">
          {listening ? `${Math.round(rec.durationMs / 1000)}s · tap to send` : phase === 'thinking' ? 'Reading your records' : 'Your voice is only used for this answer'}
        </AppText>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, paddingHorizontal: space.page },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: space.xl },
  reply: { borderRadius: 24, padding: space.xl, gap: space.sm, alignSelf: 'stretch' },
  footer: { alignItems: 'center', gap: space.md },
  micWrap: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 96, height: 96, borderRadius: 48, borderWidth: 3 },
  mic: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center' },
});
