/** Live view of a raised SOS: triage result, hospitals being asked, who accepted. */
import React, { useEffect } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withTiming, Easing } from 'react-native-reanimated';
import { useCancelMyEmergency, useDispatchMyEmergency, type Emergency } from '@workspace/api-client-react';
import { AppText, Button, Card, Illustration, KeyMissingNote, Pill } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { urgency, toneColors } from '@/constants/meta';
import { errorMessage } from '@/lib/api';
import { radius, space } from '@/constants/layout';

export function EmergencyStatus({ e, keyMissing, onChanged }: { e: Emergency; keyMissing: string[]; onChanged: () => void }) {
  const c = useColors();
  const dispatch = useDispatchMyEmergency({ mutation: { onSuccess: onChanged } });
  const cancel = useCancelMyEmergency({ mutation: { onSuccess: onChanged } });
  const u = e.triage ? urgency[e.triage.urgency] : undefined;

  return (
    <View style={{ gap: space.lg }}>
      <Headline e={e} />

      {e.triage && u ? (
        <Animated.View entering={FadeInDown} style={[styles.triage, { backgroundColor: toneColors[u.tone].bg }]}>
          <Pill label={u.label} tone={u.tone === 'sun' ? 'warn' : u.tone === 'neutral' ? 'neutral' : (u.tone as 'brand' | 'ok' | 'info')} icon="activity" />
          <AppText variant="bodyStrong">{e.triage.recommendedAction}</AppText>
          {e.transcript ? (
            <AppText variant="caption" color="ink3">
              You said: {e.transcript}
            </AppText>
          ) : null}
        </Animated.View>
      ) : null}

      {e.status === 'triaged' ? (
        <Button
          testID="button-escalate-sos"
          label="It is an emergency, alert hospitals"
          icon="alert-triangle"
          loading={dispatch.isPending}
          onPress={() => dispatch.mutate({ id: e.id })}
        />
      ) : null}

      {e.acceptedHospital ? (
        <Card style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Illustration name="care" size={56} />
            <View style={{ flex: 1 }}>
              <AppText variant="heading">{e.acceptedHospital.name}</AppText>
              <AppText variant="caption" color="ink3">
                {e.acceptedHospital.city}
                {e.acceptedHospital.distanceKm != null ? ` · ${e.acceptedHospital.distanceKm.toFixed(1)} km` : ''}
              </AppText>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button label="Call" icon="phone" size="md" style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${e.acceptedHospital!.phone}`)} />
            <Button label="Directions" icon="navigation" variant="outline" size="md" style={{ flex: 1 }} onPress={() => Linking.openURL(e.acceptedHospital!.directionsUrl)} />
          </View>
        </Card>
      ) : null}

      {e.offers.length && e.status === 'dispatching' ? (
        <Card style={{ paddingVertical: space.xs }}>
          {e.offers.map((o, i) => (
            <View key={o.organizationId} style={[styles.offer, i < e.offers.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
              <View style={[styles.dot, { backgroundColor: o.status === 'pending' ? c.sun : o.status === 'accepted' ? c.ok : c.lineStrong }]} />
              <AppText variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                {o.organizationName}
              </AppText>
              <AppText variant="caption" color="ink3">
                {o.status === 'pending' ? 'Asking...' : o.status}
              </AppText>
            </View>
          ))}
        </Card>
      ) : null}

      <KeyMissingNote keys={keyMissing} />
      {dispatch.isError || cancel.isError ? (
        <AppText variant="label" color="brandInk">
          {errorMessage(dispatch.error ?? cancel.error)}
        </AppText>
      ) : null}

      {e.status === 'dispatching' || e.status === 'triaged' ? (
        <Button testID="button-cancel-sos" label="Cancel SOS" variant="ghost" loading={cancel.isPending} onPress={() => cancel.mutate({ id: e.id })} />
      ) : null}
    </View>
  );
}

function Headline({ e }: { e: Emergency }) {
  const c = useColors();
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.out(Easing.quad) }), -1, false);
  }, [pulse]);
  const ring = useAnimatedStyle(() => ({ opacity: 1 - pulse.value, transform: [{ scale: 0.8 + pulse.value * 0.9 }] }));
  const live = e.status === 'dispatching';

  const text: Record<string, [string, string]> = {
    triaged: ['Not marked urgent', 'The assistant thinks this can wait. If you feel it is serious, alert hospitals now.'],
    dispatching: ['Alerting hospitals', `Asking ${e.pendingCount || e.contactedCount} nearby ${e.contactedCount === 1 ? 'hospital' : 'hospitals'} with your health card.`],
    accepted: ['Help is on the way', 'A hospital accepted. Call them or head there now.'],
    unanswered: ['No hospital answered', 'Please call 108 for an ambulance now.'],
    cancelled: ['SOS cancelled', 'Hospitals have been told. Stay safe.'],
    resolved: ['Emergency closed', 'Hospitals have been told. Stay safe.'],
  };
  const [title, body] = text[e.status] ?? ['SOS sent', ''];

  return (
    <View style={{ alignItems: 'center', gap: space.md }}>
      <View style={styles.artWrap}>
        {live ? <Animated.View style={[styles.ring, { borderColor: c.brand }, ring]} /> : null}
        {e.status === 'accepted' ? (
          <View style={[styles.okCircle, { backgroundColor: c.ok }]}>
            <Feather name="check" size={44} color="#fff" />
          </View>
        ) : (
          <Illustration name="sos" size={120} />
        )}
      </View>
      <AppText variant="title" align="center">
        {title}
      </AppText>
      <AppText variant="body" color="ink2" align="center">
        {body}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  triage: { padding: space.lg, borderRadius: radius.lg, gap: space.sm },
  offer: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  artWrap: { width: 140, height: 140, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 130, height: 130, borderRadius: 65, borderWidth: 3 },
  okCircle: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
});
