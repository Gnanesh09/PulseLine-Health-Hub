/**
 * Live voice call with PulseLine, the same agent as the website's call.
 * Your voice streams in as you talk and the answer streams back as it is
 * spoken, so it feels like a phone call: no waiting for a whole reply, and
 * you can talk over it to interrupt. Cards (hospitals, bookings, approvals,
 * SOS) appear while it works. The call is saved to your Ask history.
 *
 * If the live call can't start on a phone, "Step-by-step call" is the backup.
 */
import React, { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { getListAgentActionsQueryKey, getListConversationsQueryKey, useGetMyProfile } from '@workspace/api-client-react';
import { AppText, Button, Illustration, KeyMissingNote, PressableScale, useBottomInset, useTopInset } from '@/components/ui';
import { MessageBubble } from '@/components/ai/MessageBubble';
import { CallCardView } from '@/components/ai/Cards';
import { CallEngine } from '@/components/call/CallEngine';
import { useLiveCall } from '@/hooks/useLiveCall';
import { useChat } from '@/providers/ChatProvider';
import { useColors } from '@/hooks/useColors';
import { haptic } from '@/lib/haptics';
import { radius, space } from '@/constants/layout';

export default function CallScreen() {
  const c = useColors();
  const qc = useQueryClient();
  const top = useTopInset();
  const bottom = useBottomInset(false);
  const { conversationId, open } = useChat();
  const me = useGetMyProfile();
  const firstName = me.data?.name?.split(' ')[0];
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const call = useLiveCall({
    onEmergency: (id) => {
      haptic.warning();
      router.push({ pathname: '/sos', params: { emergencyId: String(id) } });
    },
    onEnded: (id) => {
      qc.invalidateQueries({ queryKey: getListConversationsQueryKey() });
      qc.invalidateQueries({ queryKey: getListAgentActionsQueryKey({ status: 'pending' }) });
      // Show the call in the Ask tab so you can keep going by typing.
      if (id) open(id).catch(() => undefined);
    },
  });

  // Pick up as soon as the screen opens, carrying on from the current chat.
  useEffect(() => {
    call.start(conversationId ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (call.status === 'live') haptic.heavy();
  }, [call.status]);

  // Avatar halo follows whoever is talking.
  const { micLevel, outLevel } = call;
  const halo = useAnimatedStyle(() => {
    const l = Math.max(micLevel.value, outLevel.value);
    return { transform: [{ scale: 1 + l * 0.18 }], opacity: 0.35 + l * 0.65 };
  });

  const live = call.status === 'live';
  // Once the conversation has a few lines, shrink the avatar to leave room for captions and cards.
  const compact = call.items.length > 1;
  const over = call.status === 'ended' || call.status === 'failed';
  const voiceKeyMissing = call.error?.code === 'key_missing';
  const phase = over
    ? call.status === 'failed'
      ? voiceKeyMissing
        ? 'Voice key not set'
        : 'Call dropped'
      : 'Call ended'
    : call.status !== 'live'
      ? 'Calling...'
      : call.muted
        ? 'You are muted'
        : call.agentState === 'speaking'
          ? 'Speaking'
          : call.agentState === 'thinking'
            ? 'Thinking'
            : 'Listening';
  const hint = over
    ? ''
    : call.status !== 'live'
      ? 'Connecting your care assistant'
      : call.tool
        ? call.tool
        : call.muted
          ? 'Tap the mic to talk again'
          : call.agentState === 'speaking'
            ? 'Just start talking to cut in'
            : call.agentState === 'thinking'
              ? 'Reading your records'
              : 'Go ahead, I am listening';

  const hangUp = () => {
    haptic.heavy();
    call.end();
  };

  return (
    <View testID="screen-call" style={[styles.fill, { backgroundColor: c.canvas, paddingTop: top + space.sm, paddingBottom: bottom }]}>
      <CallEngine ref={call.engine} onMessage={call.onMessage} />

      <View style={styles.header}>
        <PressableScale testID="button-close-voice" onPress={() => router.back()} style={[styles.headBtn, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Feather name="chevron-down" size={20} color={c.ink} />
        </PressableScale>
        <View style={{ alignItems: 'center' }}>
          <AppText variant="bodyStrong">PulseLine</AppText>
          <AppText variant="caption" color={call.status === 'failed' ? 'brandInk' : 'ink3'} testID="text-call-status">
            {live && call.startedAt ? <Timer since={call.startedAt} /> : live ? 'Live' : phase}
          </AppText>
        </View>
        <PressableScale testID="button-open-chat" onPress={() => router.replace('/ai')} style={[styles.headBtn, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Feather name="message-circle" size={19} color={c.ink} />
        </PressableScale>
      </View>

      <View style={[styles.stage, compact && { paddingTop: space.sm, paddingBottom: space.sm }]}>
        <View style={[styles.avatarWrap, compact && styles.avatarWrapSmall]}>
          <Animated.View style={[styles.halo, compact && styles.haloSmall, { backgroundColor: c.tileRose }, halo]} />
          <View style={[styles.avatar, compact && styles.avatarSmall, { backgroundColor: c.surface, borderColor: c.line }]}>
            <Illustration name="ai" size={compact ? 64 : 96} />
          </View>
        </View>
        <AppText variant="title" align="center" testID="text-call-phase">
          {phase}
        </AppText>
        {hint ? (
          <AppText variant="label" color={call.tool ? 'brandInk' : 'ink3'} align="center" testID="text-call-hint">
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
        {call.items.length === 0 && !over ? (
          <View style={[styles.opening, { backgroundColor: c.surface, borderColor: c.line }]}>
            <AppText variant="body" color="ink2">
              Hi{firstName ? ` ${firstName}` : ''}, talk to me like a phone call. Ask about a report, a medicine, book a visit, or say "I need help" in an emergency.
            </AppText>
          </View>
        ) : null}
        {call.items.map((it) =>
          it.type === 'line' ? (
            <MessageBubble key={it.id} item={it.role === 'user' ? { id: it.id, role: 'user', text: it.text, voice: true } : { id: it.id, role: 'assistant', text: it.text }} />
          ) : (
            <CallCardView key={it.id} card={it.card} onDecided={call.actionDecided} />
          ),
        )}
        {call.keyMissing.length ? <KeyMissingNote keys={call.keyMissing} /> : null}
        {call.notice ? (
          <AppText variant="label" color="ink2" align="center" testID="text-call-notice">
            {call.notice}
          </AppText>
        ) : null}
        {call.error ? (
          <AppText variant="label" color="brandInk" align="center" testID="text-call-error">
            {call.error.message}
          </AppText>
        ) : null}
      </ScrollView>

      {over ? (
        <View style={styles.endActions}>
          <Button testID="button-call-again" label="Call again" icon="phone" onPress={() => call.start(call.conversationId)} />
          {voiceKeyMissing ? (
            <Button testID="button-call-type" label="Type instead" icon="message-circle" variant="outline" onPress={() => router.replace('/ai')} />
          ) : call.status === 'failed' ? (
            <Button testID="button-call-steps" label="Step-by-step call" icon="mic" variant="outline" onPress={() => router.replace('/voice-steps')} />
          ) : (
            <Button testID="button-call-to-chat" label="Open in chat" icon="message-circle" variant="outline" onPress={() => router.replace('/ai')} />
          )}
        </View>
      ) : (
        <View style={styles.footer}>
          <View style={styles.controls}>
            <Control
              testID="button-call-mute"
              icon={call.muted ? 'mic-off' : 'mic'}
              label={call.muted ? 'Unmute' : 'Mute'}
              active={call.muted}
              disabled={!live}
              onPress={() => {
                haptic.press();
                call.toggleMute();
              }}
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
  const [, tick] = React.useState(0);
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
  stage: { alignItems: 'center', gap: space.sm, paddingTop: space.lg, paddingBottom: space.md },
  avatarWrap: { width: 164, height: 164, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  halo: { position: 'absolute', width: 164, height: 164, borderRadius: 82 },
  avatar: { width: 128, height: 128, borderRadius: 64, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  avatarWrapSmall: { width: 108, height: 108, marginBottom: 0 },
  haloSmall: { width: 108, height: 108, borderRadius: 54 },
  avatarSmall: { width: 86, height: 86, borderRadius: 43 },
  captions: { flex: 1 },
  opening: { padding: space.lg, borderRadius: radius.lg, borderWidth: 1 },
  footer: { alignItems: 'center', gap: space.lg, paddingTop: space.md },
  controls: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-evenly', alignSelf: 'stretch' },
  control: { width: 58, height: 58, borderRadius: 29, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  end: { width: 74, height: 74, borderRadius: 37, alignItems: 'center', justifyContent: 'center' },
  endActions: { gap: space.md, paddingTop: space.sm },
});
