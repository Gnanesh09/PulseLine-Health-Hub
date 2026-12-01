/**
 * SOS. Hold the big button and speak (release to send), or pick what is
 * happening and tap Send. Location is attached when allowed. Then the live
 * status refreshes every 3 seconds.
 */
import React, { useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { getGetPatientHomeQueryKey, raiseSos, useGetMyEmergency, type SosInput } from '@workspace/api-client-react';
import { AppText, Button, Chip, Field, Screen, SheetHeader } from '@/components/ui';
import { EmergencyStatus } from '@/components/sos/EmergencyStatus';
import { Waveform } from '@/components/ai/Waveform';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { useDeviceLocation } from '@/hooks/useDeviceLocation';
import { useColors } from '@/hooks/useColors';
import { errorMessage, toUploadBlob } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { radius, space } from '@/constants/layout';

const QUICK = ['Chest pain', 'Cannot breathe', 'Accident', 'Fainted', 'Heavy bleeding', 'Stroke signs'];
const MIN_HOLD_MS = 700;
const LIVE = ['dispatching', 'triaged'];

export default function SosScreen() {
  const c = useColors();
  const qc = useQueryClient();
  const loc = useDeviceLocation();
  const rec = useVoiceRecorder();
  const [picked, setPicked] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const params = useLocalSearchParams<{ emergencyId?: string }>();
  const [emergencyId, setEmergencyId] = useState<number | null>(params.emergencyId ? Number(params.emergencyId) || null : null);
  const [typed, setTyped] = useState('');
  const [keyMissing, setKeyMissing] = useState<string[]>([]);
  const heldAt = useRef(0);

  const live = useGetMyEmergency(emergencyId ?? 0, {
    query: {
      enabled: !!emergencyId,
      refetchInterval: (q) => (q.state.data && LIVE.includes(q.state.data.status) ? 3000 : false),
    },
  });

  const scale = useSharedValue(1);
  const btn = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  async function send(input: Omit<SosInput, 'latitude' | 'longitude'>) {
    setSending(true);
    setError(null);
    try {
      const coords = loc.coords ?? (await loc.request());
      const res = await raiseSos({ ...input, ...(coords ? { latitude: coords.latitude, longitude: coords.longitude } : {}) });
      haptic.warning();
      setKeyMissing(res.keyMissing);
      setEmergencyId(res.emergency.id);
      qc.setQueryData(live.queryKey, res.emergency);
      qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
    } catch (e) {
      haptic.error();
      setError(errorMessage(e, 'SOS could not be sent. Call 108 now.'));
    } finally {
      setSending(false);
    }
  }

  async function holdStart() {
    setError(null);
    heldAt.current = Date.now();
    scale.value = withSpring(0.92);
    const ok = await rec.start().catch(() => false);
    if (ok) haptic.heavy();
    else setError('Microphone is off. Pick what is happening below instead.');
  }

  async function holdEnd() {
    scale.value = withTiming(1);
    const file = await rec.stop();
    if (!file) return;
    if (Date.now() - heldAt.current < MIN_HOLD_MS) {
      setError('Hold the button while you speak.');
      return;
    }
    const audio = await toUploadBlob(file);
    send({ audio, ...(picked ? { text: picked } : {}) });
  }

  if (emergencyId && live.data) {
    return (
      <Screen testID="screen-sos-status" withTabBar={false} header={<SheetHeader title="SOS" mode="close" />}>
        <EmergencyStatus e={live.data} keyMissing={keyMissing} onChanged={() => live.refetch()} />
        <EmergencyNumbers />
      </Screen>
    );
  }

  return (
    <Screen testID="screen-sos" withTabBar={false} header={<SheetHeader title="Emergency" mode="close" />}>
      <View style={styles.center}>
        <AppText variant="display" align="center">
          {rec.recording ? 'Listening...' : sending ? 'Sending SOS...' : 'Hold and speak'}
        </AppText>
        <AppText variant="body" color="ink2" align="center" style={{ maxWidth: 300 }}>
          Say what is happening. Nearby hospitals get your voice note, location and health card.
        </AppText>

        <View style={styles.btnWrap}>
          <View style={[styles.halo, { backgroundColor: c.brandSoft }]} />
          <View style={[styles.halo2, { backgroundColor: c.tileRose }]} />
          <Pressable testID="button-sos-hold" onPressIn={holdStart} onPressOut={holdEnd} disabled={sending}>
            <Animated.View style={[styles.btn, { backgroundColor: rec.recording ? c.brandDeep : c.brand }, btn]}>
              <Feather name={rec.recording ? 'mic' : 'alert-triangle'} size={44} color="#fff" />
              <AppText variant="heading" style={{ color: '#fff' }}>
                SOS
              </AppText>
            </Animated.View>
          </Pressable>
        </View>
        {rec.recording ? (
          <Animated.View entering={FadeIn}>
            <Waveform level={rec.level} color={c.brand} height={50} />
          </Animated.View>
        ) : null}
      </View>

      <View style={{ gap: space.sm }}>
        <AppText variant="overline" color="ink3">
          OR TAP WHAT IS HAPPENING
        </AppText>
        <View style={styles.chips}>
          {QUICK.map((q) => (
            <Chip key={q} label={q} active={picked === q} onPress={() => setPicked(picked === q ? null : q)} testID={`chip-sos-${q}`} />
          ))}
        </View>
        <Field
          testID="input-sos-text"
          icon="edit-3"
          placeholder="Or type it, e.g. my father collapsed"
          value={typed}
          onChangeText={setTyped}
          returnKeyType="send"
          onSubmitEditing={() => {
            const text = [picked, typed.trim()].filter(Boolean).join('. ');
            if (text) send({ text });
          }}
        />
        {picked || typed.trim() ? (
          <Button
            testID="button-sos-send"
            label={picked && !typed.trim() ? `Send SOS: ${picked}` : 'Send SOS'}
            icon="send"
            loading={sending}
            onPress={() => send({ text: [picked, typed.trim()].filter(Boolean).join('. ') })}
          />
        ) : null}
      </View>

      <View style={[styles.loc, { backgroundColor: c.surface }]}>
        <Feather name="map-pin" size={15} color={loc.coords ? c.ok : c.ink3} />
        <AppText variant="caption" color="ink2" style={{ flex: 1 }}>
          {loc.coords ? 'Your location will be shared' : loc.status === 'denied' ? 'Location is off. Hospitals will use the city on your profile.' : 'Finding your location...'}
        </AppText>
      </View>

      {error ? (
        <AppText variant="label" color="brandInk" align="center">
          {error}
        </AppText>
      ) : null}
      <EmergencyNumbers />
    </Screen>
  );
}

function EmergencyNumbers() {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      {[
        { n: '108', l: 'Ambulance' },
        { n: '112', l: 'Emergency' },
      ].map((x) => (
        <Button key={x.n} testID={`call-${x.n}`} label={`${x.n} ${x.l}`} icon="phone" variant="soft" size="md" style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${x.n}`)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: space.md, paddingTop: space.md },
  btnWrap: { width: 230, height: 230, alignItems: 'center', justifyContent: 'center', marginVertical: space.md },
  halo: { position: 'absolute', width: 230, height: 230, borderRadius: 115 },
  halo2: { position: 'absolute', width: 190, height: 190, borderRadius: 95 },
  btn: { width: 150, height: 150, borderRadius: 75, alignItems: 'center', justifyContent: 'center', gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  loc: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md },
});
