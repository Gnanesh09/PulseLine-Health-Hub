/**
 * Real phone calls: PulseLine Care (a Bolna voice agent) rings the patient's own phone.
 * Shared pieces for the calls screens, the Ask tab and the profile.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import {
  getGetPhoneCallQueryKey,
  getListPhoneCallsQueryKey,
  useCancelPhoneCall,
  useCreatePhoneCall,
  useGetCallSetup,
  useListPhoneCalls,
  type PhoneCall,
} from '@workspace/api-client-react';
import { AppText, Button, Card, PressableScale, Skeleton } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { apiUrl, errorMessage } from '@/lib/api';
import { getToken } from '@/lib/session';
import { haptic } from '@/lib/haptics';
import { formatDateTime, relativeDay, time } from '@/lib/format';
import { radius, space } from '@/constants/layout';

export const OPEN_PHASES = ['connecting', 'ringing', 'live'];

export const CALL_LANGS = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ta', label: 'Tamil' },
  { code: 'te', label: 'Telugu' },
  { code: 'kn', label: 'Kannada' },
  { code: 'ml', label: 'Malayalam' },
  { code: 'mr', label: 'Marathi' },
  { code: 'bn', label: 'Bengali' },
  { code: 'gu', label: 'Gujarati' },
];

type Tone = 'neutral' | 'brand' | 'ok' | 'warn' | 'info';
const PHASE: Record<string, { label: string; tone: Tone; icon: keyof typeof Feather.glyphMap }> = {
  scheduled: { label: 'Scheduled', tone: 'info', icon: 'calendar' },
  connecting: { label: 'Connecting', tone: 'warn', icon: 'phone-outgoing' },
  ringing: { label: 'Ringing your phone', tone: 'warn', icon: 'phone-outgoing' },
  live: { label: 'On the call', tone: 'ok', icon: 'phone-call' },
  ended: { label: 'Completed', tone: 'neutral', icon: 'phone-incoming' },
  missed: { label: 'Not answered', tone: 'brand', icon: 'phone-missed' },
  canceled: { label: 'Canceled', tone: 'neutral', icon: 'phone-off' },
  failed: { label: 'Failed', tone: 'brand', icon: 'phone-off' },
};

export const phaseMeta = (phase: string) => PHASE[phase] ?? PHASE.connecting!;

export function durationText(sec?: number | null) {
  if (!sec) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m} min ${s.toString().padStart(2, '0')} s` : `${s} s`;
}

export function callTitle(call: PhoneCall) {
  if (call.summary) return call.summary.split(/(?<=[.!?])\s/)[0] ?? call.summary;
  return call.purpose || (call.scheduledAt ? 'Scheduled check-in' : 'Call you asked for');
}

function useTone(tone: Tone) {
  const c = useColors();
  return {
    neutral: [c.subtle, c.ink2],
    brand: [c.brandSoft, c.brandInk],
    ok: [c.okSoft, c.ok],
    warn: [c.warnSoft, c.warn],
    info: [c.infoSoft, c.info],
  }[tone] as [string, string];
}

export function PhaseBadge({ phase }: { phase: string }) {
  const m = phaseMeta(phase);
  const [bg, fg] = useTone(m.tone);
  const live = OPEN_PHASES.includes(phase);
  return (
    <View testID={`badge-call-${phase}`} style={[styles.badge, { backgroundColor: bg }]}>
      {live ? <View style={[styles.dot, { backgroundColor: fg }]} /> : null}
      <AppText variant="caption" weight="semibold" style={{ color: fg }}>
        {m.label}
      </AppText>
    </View>
  );
}

export function PhaseIcon({ phase, size = 40 }: { phase: string; size?: number }) {
  const c = useColors();
  const m = phaseMeta(phase);
  const dark = phase === 'ended';
  const bad = phase === 'failed' || phase === 'missed';
  return (
    <View style={{ width: size, height: size, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: dark ? c.night : bad ? c.brandSoft : c.subtle }}>
      <Feather name={m.icon} size={17} color={dark ? '#fff' : bad ? c.brandInk : c.ink2} />
    </View>
  );
}

/** Calls list with a fast poll while a call is open (the app has no socket). */
export function usePhoneCalls() {
  return useListPhoneCalls({
    query: {
      queryKey: getListPhoneCallsQueryKey(),
      refetchInterval: (q) => ((q.state.data ?? []).some((x) => OPEN_PHASES.includes(x.phase)) ? 3000 : 20000),
    },
  });
}

export function ActiveCallCard({ call }: { call: PhoneCall }) {
  const c = useColors();
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const cancel = useCancelPhoneCall({
    mutation: {
      onSuccess: () => {
        haptic.success();
        qc.invalidateQueries({ queryKey: getListPhoneCallsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetPhoneCallQueryKey(call.id) });
      },
      onError: (e) => setErr(errorMessage(e)),
    },
  });
  const canCancel = call.phase === 'scheduled' || call.phase === 'connecting' || call.phase === 'ringing';
  const sub =
    call.phase === 'scheduled' && call.scheduledAt
      ? `${formatDateTime(call.scheduledAt)} · ${call.languageLabel}`
      : call.phase === 'live'
        ? `Talking in ${call.languageLabel}. Hang up on your phone to end.`
        : `Calling ${call.toPhone}. Keep your phone close.`;
  return (
    <View testID={`card-active-call-${call.id}`} style={[styles.active, { backgroundColor: c.surface, borderColor: c.line }]}>
      <PressableScale onPress={() => router.push(`/calls/${call.id}`)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <PhaseIcon phase={call.phase} />
        <View style={{ flex: 1, gap: 4 }}>
          <PhaseBadge phase={call.phase} />
          <AppText variant="caption" color="ink3" numberOfLines={2}>
            {err ?? sub}
          </AppText>
        </View>
      </PressableScale>
      {canCancel ? (
        <PressableScale testID={`button-cancel-call-${call.id}`} hitSlop={6} disabled={cancel.isPending} onPress={() => cancel.mutate({ id: call.id })} style={[styles.cancel, { backgroundColor: c.subtle }]}>
          {cancel.isPending ? <ActivityIndicator size="small" color={c.ink2} /> : <Feather name="x" size={17} color={c.ink2} />}
        </PressableScale>
      ) : null}
    </View>
  );
}

/** "Call my phone" card: call now, schedule, open calls with cancel, link to history. */
export function PhoneCallPanel({ showHistoryLink = true }: { showHistoryLink?: boolean }) {
  const c = useColors();
  const qc = useQueryClient();
  const setup = useGetCallSetup();
  const calls = usePhoneCalls();
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const create = useCreatePhoneCall({
    mutation: {
      onSuccess: () => {
        haptic.success();
        setMsg({ tone: 'ok', text: 'Calling your phone. Pick up when it rings.' });
        qc.invalidateQueries({ queryKey: getListPhoneCallsQueryKey() });
      },
      onError: (e) => {
        haptic.warning();
        setMsg({ tone: 'err', text: errorMessage(e) });
        qc.invalidateQueries({ queryKey: getListPhoneCallsQueryKey() });
      },
    },
  });

  if (setup.isLoading) return <Skeleton height={150} radius={radius.xl} />;
  const s = setup.data;
  const open = (calls.data ?? []).filter((x) => OPEN_PHASES.includes(x.phase) || x.phase === 'scheduled');
  const busy = open.some((x) => OPEN_PHASES.includes(x.phase));
  let note: string | null = null;
  if (!s || !s.enabled) note = 'Calling is not set up yet. An admin needs to add a Bolna key.';
  else if (!s.phoneOnProfile) note = 'Add your phone number to your profile so PulseLine knows where to call.';
  else if (!s.phoneValid) note = 'The phone on your profile does not look valid. Use a 10-digit mobile number.';
  const ready = !note && s;

  return (
    <Card testID="panel-phone-call" style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
        <View style={[styles.hero, { backgroundColor: c.brand }]}>
          <Feather name="phone-call" size={20} color="#fff" />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong" weight="semibold">
            Call my phone
          </AppText>
          <AppText variant="label" color="ink3" testID="text-phone-call-sub">
            {ready ? `PulseLine Care rings ${s.phone} and talks in ${s.languageLabel}. It knows your medicines and records.` : note}
          </AppText>
        </View>
      </View>
      {ready ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button
            testID="button-call-my-phone"
            size="md"
            icon="phone-call"
            label={busy ? 'Call in progress' : 'Call now'}
            loading={create.isPending}
            disabled={busy}
            onPress={() => {
              setMsg(null);
              create.mutate({ data: { language: s.language } });
            }}
            style={{ flex: 1 }}
          />
          <Button testID="button-schedule-call" size="md" variant="outline" icon="calendar" label="Schedule" onPress={() => router.push('/calls/schedule')} />
        </View>
      ) : !s?.phoneOnProfile || !s?.phoneValid ? (
        s?.enabled ? <Button testID="button-add-phone" size="md" variant="soft" icon="edit-2" label="Add phone number" onPress={() => router.push('/profile/edit')} /> : null
      ) : null}
      {msg ? (
        <View testID="text-call-message" style={[styles.msg, { backgroundColor: msg.tone === 'ok' ? c.okSoft : c.brandSoft }]}>
          <AppText variant="label" style={{ color: msg.tone === 'ok' ? c.ok : c.brandInk }}>
            {msg.text}
          </AppText>
        </View>
      ) : null}
      {open.map((x) => (
        <ActiveCallCard key={x.id} call={x} />
      ))}
      {showHistoryLink ? (
        <PressableScale testID="link-call-history" onPress={() => router.push('/calls')} style={styles.link}>
          <AppText variant="label" color="ink2">
            Call history{calls.data?.length ? ` · ${calls.data.length}` : ''}
          </AppText>
          <Feather name="chevron-right" size={16} color={c.ink3} />
        </PressableScale>
      ) : null}
    </Card>
  );
}

export function CallRow({ call, last }: { call: PhoneCall; last?: boolean }) {
  const c = useColors();
  const when = call.phase === 'scheduled' && call.scheduledAt ? call.scheduledAt : call.startedAt ?? call.createdAt;
  return (
    <PressableScale testID={`row-call-${call.id}`} onPress={() => router.push(`/calls/${call.id}`)} style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
      <PhaseIcon phase={call.phase} />
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {callTitle(call)}
        </AppText>
        <AppText variant="caption" color="ink3">
          {relativeDay(when)}, {time(when)}
          {call.durationSec ? ` · ${durationText(call.durationSec)}` : ''} · {phaseMeta(call.phase).label}
        </AppText>
      </View>
      <Feather name="chevron-right" size={18} color={c.ink3} />
    </PressableScale>
  );
}

/** Plays the call recording. The API needs the bearer token, so web fetches it into a blob first. */
export function RecordingPlayer({ callId }: { callId: number }) {
  const c = useColors();
  const [source, setSource] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const url = apiUrl(`/api/calls/${callId}/recording`);

  useEffect(() => {
    let revoke: string | null = null;
    let alive = true;
    const token = getToken();
    if (Platform.OS !== 'web') {
      setSource({ uri: url, headers: token ? { Authorization: `Bearer ${token}` } : undefined });
      return;
    }
    fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : undefined, credentials: 'include' })
      .then(async (r) => {
        if (!r.ok) throw new Error('Recording is not available yet.');
        const blob = await r.blob();
        if (!alive) return;
        revoke = URL.createObjectURL(blob);
        setSource({ uri: revoke });
      })
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : 'Recording is not available.'));
    return () => {
      alive = false;
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [url]);

  const player = useAudioPlayer(source ?? undefined);
  const status = useAudioPlayerStatus(player);
  const playing = status.playing;
  const dur = status.duration || 0;
  const pos = status.currentTime || 0;
  const pct = dur ? Math.min(1, pos / dur) : 0;
  const fmt = (s: number) => `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, '0')}`;

  const toggle = async () => {
    if (!source) return;
    if (playing) {
      player.pause();
      return;
    }
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => undefined);
    if (dur && pos >= dur - 0.3) await player.seekTo(0);
    player.play();
  };

  return (
    <Card testID="card-call-recording" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <PressableScale testID="button-play-recording" onPress={toggle} disabled={!source} style={[styles.play, { backgroundColor: source ? c.brand : c.subtle }]}>
        {!source && !err ? <ActivityIndicator color={c.ink3} /> : <Feather name={playing ? 'pause' : 'play'} size={20} color={source ? '#fff' : c.ink3} />}
      </PressableScale>
      <View style={{ flex: 1, gap: 6 }}>
        {err ? (
          <AppText variant="label" color="ink3">
            {err}
          </AppText>
        ) : (
          <>
            <View style={[styles.track, { backgroundColor: c.subtle }]}>
              <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: c.brand }]} />
            </View>
            <AppText variant="caption" color="ink3">
              {fmt(pos)}
              {dur ? ` / ${fmt(dur)}` : ''}
            </AppText>
          </>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  active: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.md },
  cancel: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  hero: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  msg: { borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  play: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
