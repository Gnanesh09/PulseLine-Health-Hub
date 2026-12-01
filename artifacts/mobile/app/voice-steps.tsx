/**
 * Step-by-step voice call (backup for phones where the live call can't start).
 * Hands-free: it listens, notices when you stop
 * talking, answers out loud, then listens again until you hang up.
 *
 * Each turn goes through the same voice endpoint as before (speech to text,
 * the care agent, then text to speech), so it works in Expo Go on iOS and
 * Android. Every turn is also added to the Ask chat.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { aiVoiceTurn, useGetMyProfile } from '@workspace/api-client-react';
import { AppText, Button, Illustration, KeyMissingNote, PressableScale, useBottomInset, useTopInset } from '@/components/ui';
import { MessageBubble, type ChatItem } from '@/components/ai/MessageBubble';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { useChat } from '@/providers/ChatProvider';
import { useColors } from '@/hooks/useColors';
import { errorMessage, toUploadBlob } from '@/lib/api';
import { playReply, stopReply } from '@/lib/playback';
import { haptic } from '@/lib/haptics';
import { radius, space } from '@/constants/layout';

type Phase = 'calling' | 'listening' | 'thinking' | 'speaking' | 'muted' | 'ended' | 'failed';

const STATUS: Record<Phase, string> = {
  calling: 'Calling...',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
  muted: 'You are muted',
  ended: 'Call ended',
  failed: 'Call dropped',
};

// Voice activity detection (dB from the recorder's meter).
const LOUD_DB = -38;
const SILENCE_AFTER_SPEECH_MS = 1300;
const MAX_TURN_MS = 30_000;
const IDLE_RESTART_MS = 20_000;
const HAS_METER = Platform.OS !== 'web';

let lineSeq = 0;
const lid = () => `call-${Date.now()}-${++lineSeq}`;

export default function CallScreen() {
  const c = useColors();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const rec = useVoiceRecorder();
  const { conversationId, addVoiceTurn } = useChat();
  const me = useGetMyProfile();
  const firstName = me.data?.name?.split(' ')[0];

  const [phase, setPhaseState] = useState<Phase>('calling');
  const [lines, setLines] = useState<ChatItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [keyMissing, setKeyMissing] = useState<string[]>([]);
  const [connectedAt, setConnectedAt] = useState<number | null>(null);

  const phaseRef = useRef<Phase>('calling');
  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const ended = useRef(false);
  const heard = useRef(false);
  const loudFrames = useRef(0);
  const lastLoudAt = useRef(0);
  const failures = useRef(0);
  const convRef = useRef<number | undefined>(conversationId);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const listen = useCallback(async () => {
    if (ended.current || phaseRef.current === 'muted') return;
    heard.current = false;
    loudFrames.current = 0;
    lastLoudAt.current = 0;
    const ok = await rec.start().catch(() => false);
    if (ended.current) {
      await rec.stop().catch(() => null);
      return;
    }
    if (!ok) {
      setNotice('Microphone access is off. Allow it in Settings to call PulseLine.');
      setPhase('failed');
      return;
    }
    setPhase('listening');
  }, [rec]);

  // Ring briefly, then pick up.
  useEffect(() => {
    const t = setTimeout(() => {
      if (ended.current) return;
      haptic.heavy();
      setConnectedAt(Date.now());
      listen();
    }, 1100);
    return () => {
      clearTimeout(t);
      ended.current = true;
      stopReply();
      rec.stop().catch(() => null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendTurn = useCallback(async () => {
    if (phaseRef.current !== 'listening') return;
    setPhase('thinking');
    haptic.press();
    const file = await rec.stop().catch(() => null);
    if (ended.current) return;
    if (!file) {
      listen();
      return;
    }
    try {
      const audio = await toUploadBlob(file);
      const t = await aiVoiceTurn({ audio, conversationId: convRef.current, speak: true });
      if (ended.current) return;
      failures.current = 0;
      convRef.current = t.conversationId;
      addVoiceTurn(t);
      setKeyMissing(t.keyMissing ?? []);
      setLines((prev) => [
        ...prev,
        ...(t.transcript ? [{ id: lid(), role: 'user' as const, text: t.transcript, voice: true }] : []),
        { id: lid(), role: 'assistant' as const, text: t.reply, turn: t },
      ]);
      if (t.audioBase64) {
        setPhase('speaking');
        await playReply(t.audioBase64, t.audioMime ?? 'audio/mpeg', () => {
          if (phaseRef.current === 'speaking') listen();
        });
      } else {
        listen();
      }
    } catch (e) {
      if (ended.current) return;
      failures.current += 1;
      haptic.error();
      const msg = errorMessage(e, 'I could not hear that. Please say it again.');
      if (failures.current >= 3) {
        setNotice(msg);
        setPhase('failed');
        return;
      }
      setNotice(msg);
      setTimeout(() => setNotice(null), 4000);
      listen();
    }
  }, [rec, listen, addVoiceTurn]);

  // Notice when the caller starts and stops talking.
  useEffect(() => {
    if (phase !== 'listening' || !rec.recording) return;
    const now = Date.now();
    const m = rec.metering;
    if (HAS_METER && m != null) {
      if (m > LOUD_DB) {
        loudFrames.current += 1;
        lastLoudAt.current = now;
        if (loudFrames.current >= 2) heard.current = true;
      } else if (!heard.current) {
        loudFrames.current = 0;
      }
      if (heard.current && now - lastLoudAt.current > SILENCE_AFTER_SPEECH_MS) {
        sendTurn();
        return;
      }
    }
    if (rec.durationMs > MAX_TURN_MS) {
      sendTurn();
      return;
    }
    // Nobody spoke for a while: start a fresh clip so it stays small.
    if (HAS_METER && !heard.current && rec.durationMs > IDLE_RESTART_MS) {
      rec.stop().then(() => {
        if (phaseRef.current === 'listening') listen();
      });
    }
  }, [phase, rec.metering, rec.durationMs, rec.recording, rec, sendTurn, listen]);

  const toggleMute = async () => {
    haptic.press();
    if (phaseRef.current === 'muted') {
      phaseRef.current = 'listening';
      listen();
      return;
    }
    if (phaseRef.current === 'listening') await rec.stop().catch(() => null);
    if (phaseRef.current === 'speaking') stopReply();
    setPhase('muted');
  };

  const interrupt = () => {
    if (phaseRef.current !== 'speaking') return;
    haptic.press();
    stopReply();
    listen();
  };

  const hangUp = async () => {
    haptic.heavy();
    ended.current = true;
    stopReply();
    await rec.stop().catch(() => null);
    setPhase('ended');
  };

  const redial = () => {
    ended.current = false;
    failures.current = 0;
    setNotice(null);
    setPhase('calling');
    setTimeout(() => {
      setConnectedAt((t) => t ?? Date.now());
      listen();
    }, 600);
  };

  // Avatar grows a little with your voice, and with its own while it speaks.
  const level = useSharedValue(0);
  useEffect(() => {
    const target = phase === 'listening' ? (HAS_METER ? rec.level : 0.3) : phase === 'speaking' ? 0.45 : 0;
    level.value = withTiming(target, { duration: 140 });
  }, [phase, rec.level, level]);
  const halo = useAnimatedStyle(() => ({ transform: [{ scale: 1 + level.value * 0.18 }], opacity: 0.35 + level.value * 0.65 }));

  const live = phase === 'listening' || phase === 'thinking' || phase === 'speaking' || phase === 'muted';
  const over = phase === 'ended' || phase === 'failed';
  const hint =
    phase === 'listening'
      ? HAS_METER
        ? 'Go ahead, I will answer when you pause'
        : 'Speak, then tap Done talking'
      : phase === 'speaking'
        ? 'Tap the avatar to cut in'
        : phase === 'thinking'
          ? 'Reading your records'
          : phase === 'muted'
            ? 'Tap the mic to talk again'
            : phase === 'calling'
              ? 'Connecting your care assistant'
              : '';

  return (
    <View testID="screen-call" style={[styles.fill, { backgroundColor: c.canvas, paddingTop: top + space.sm, paddingBottom: bottom }]}>
      <View style={styles.header}>
        <PressableScale testID="button-close-voice" onPress={() => router.back()} style={[styles.headBtn, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Feather name="chevron-down" size={20} color={c.ink} />
        </PressableScale>
        <View style={{ alignItems: 'center' }}>
          <AppText variant="bodyStrong">PulseLine</AppText>
          <AppText variant="caption" color={phase === 'failed' ? 'brandInk' : 'ink3'} testID="text-call-status">
            {live && connectedAt ? <Timer since={connectedAt} /> : STATUS[phase]}
          </AppText>
        </View>
        <PressableScale testID="button-open-chat" onPress={() => router.replace('/ai')} style={[styles.headBtn, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Feather name="message-circle" size={19} color={c.ink} />
        </PressableScale>
      </View>

      <View style={styles.stage}>
        <PressableScale testID="button-call-avatar" haptics={false} onPress={interrupt} scaleTo={0.97} style={styles.avatarWrap}>
          <Animated.View style={[styles.halo, { backgroundColor: c.tileRose }, halo]} />
          <View style={[styles.avatar, { backgroundColor: c.surface, borderColor: c.line }]}>
            <Illustration name="ai" size={96} />
          </View>
        </PressableScale>
        <AppText variant="title" align="center" testID="text-call-phase">
          {STATUS[phase]}
        </AppText>
        {hint ? (
          <AppText variant="label" color="ink3" align="center">
            {hint}
          </AppText>
        ) : null}
      </View>

      <ScrollView
        ref={scroll}
        style={styles.captions}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.sm }}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        showsVerticalScrollIndicator={false}
      >
        {lines.length === 0 && !over ? (
          <View style={[styles.opening, { backgroundColor: c.surface, borderColor: c.line }]}>
            <AppText variant="body" color="ink2">
              Hi{firstName ? ` ${firstName}` : ''}, ask me about a report, a medicine, or how you feel today. Say "I need help" in an emergency.
            </AppText>
          </View>
        ) : null}
        {lines.map((l) => (
          <MessageBubble key={l.id} item={l} />
        ))}
        {keyMissing.length ? <KeyMissingNote keys={keyMissing} /> : null}
        {notice ? (
          <AppText variant="label" color="brandInk" align="center" testID="text-call-notice">
            {notice}
          </AppText>
        ) : null}
      </ScrollView>

      {over ? (
        <View style={styles.endActions}>
          <Button testID="button-call-again" label="Call again" icon="phone" onPress={redial} />
          <Button testID="button-call-to-chat" label="Open in chat" icon="message-circle" variant="outline" onPress={() => router.replace('/ai')} />
        </View>
      ) : (
        <View style={styles.footer}>
          {phase === 'listening' ? (
            <PressableScale testID="button-done-talking" onPress={sendTurn} style={[styles.done, { backgroundColor: c.surface, borderColor: c.lineStrong }]}>
              <Feather name="send" size={14} color={c.ink} />
              <AppText variant="label" weight="semibold">
                Done talking
              </AppText>
            </PressableScale>
          ) : (
            <View style={{ height: 40 }} />
          )}
          <View style={styles.controls}>
            <Control
              testID="button-call-mute"
              icon={phase === 'muted' ? 'mic-off' : 'mic'}
              label={phase === 'muted' ? 'Unmute' : 'Mute'}
              active={phase === 'muted'}
              disabled={phase === 'calling' || phase === 'thinking'}
              onPress={toggleMute}
            />
            <View style={{ alignItems: 'center', gap: 6 }}>
              <PressableScale testID="button-call-end" haptics={false} onPress={hangUp} scaleTo={0.92} style={[styles.end, { backgroundColor: c.brand }]}>
                <Feather name="phone-off" size={28} color="#fff" />
              </PressableScale>
              <AppText variant="caption" color="ink3">
                End
              </AppText>
            </View>
            <Control testID="button-call-chat" icon="message-square" label="Chat" onPress={() => router.replace('/ai')} />
          </View>
        </View>
      )}
    </View>
  );
}

function Control({
  icon,
  label,
  onPress,
  active,
  disabled,
  testID,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', gap: 6, opacity: disabled ? 0.45 : 1 }}>
      <PressableScale
        testID={testID}
        disabled={disabled}
        onPress={onPress}
        style={[styles.control, active ? { backgroundColor: c.night, borderColor: c.night } : { backgroundColor: c.surface, borderColor: c.line }]}
      >
        <Feather name={icon} size={22} color={active ? '#fff' : c.ink} />
      </PressableScale>
      <AppText variant="caption" color="ink3">
        {label}
      </AppText>
    </View>
  );
}

function Timer({ since }: { since: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return (
    <AppText variant="caption" color="ink3">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
    </AppText>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, paddingHorizontal: space.page },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stage: { alignItems: 'center', gap: space.sm, paddingTop: space.xl, paddingBottom: space.lg },
  avatarWrap: { width: 176, height: 176, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  halo: { position: 'absolute', width: 176, height: 176, borderRadius: 88 },
  avatar: { width: 136, height: 136, borderRadius: 68, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  captions: { flex: 1 },
  opening: { padding: space.lg, borderRadius: radius.lg, borderWidth: 1 },
  footer: { alignItems: 'center', gap: space.lg, paddingTop: space.sm },
  done: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 16, borderRadius: radius.pill, borderWidth: 1 },
  controls: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-evenly', alignSelf: 'stretch' },
  control: { width: 58, height: 58, borderRadius: 29, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  end: { width: 74, height: 74, borderRadius: 37, alignItems: 'center', justifyContent: 'center' },
  endActions: { gap: space.md, paddingTop: space.sm },
});
