/**
 * Cards the assistant shows in chat and during a call:
 * approvals (Approve / Not now), triage, a requested visit, nearby hospitals and SOS.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetPatientHomeQueryKey,
  getListAgentActionsQueryKey,
  useDecideAgentAction,
  type AgentAction,
  type Appointment,
  type TriageResult,
} from '@workspace/api-client-react';
import { AppText, Button, Pill, PressableScale } from '@/components/ui';
import { HospitalCard } from '@/components/care/HospitalCard';
import type { CallCard } from '@/components/call/types';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { formatDateTime } from '@/lib/format';
import { toneColors, urgency } from '@/constants/meta';
import { radius, shadow, space } from '@/constants/layout';

const RISK_TONE: Record<string, 'ok' | 'warn' | 'brand'> = { low: 'ok', medium: 'warn', high: 'brand' };

/** Something the assistant wants to do for you. Nothing happens until you approve. */
export function ActionCard({ action, onDecided }: { action: AgentAction; onDecided?: (a: AgentAction) => void }) {
  const c = useColors();
  const qc = useQueryClient();
  const [local, setLocal] = useState<AgentAction>(action);
  const [err, setErr] = useState<string | null>(null);
  const decide = useDecideAgentAction({
    mutation: {
      onSuccess: (a) => {
        setLocal(a);
        setErr(null);
        onDecided?.(a);
        a.status === 'rejected' ? haptic.press() : haptic.success();
        qc.invalidateQueries({ queryKey: getListAgentActionsQueryKey({ status: 'pending' }) });
        qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
      },
      onError: (e) => {
        haptic.error();
        setErr(errorMessage(e, 'Could not update this. Please try again.'));
      },
    },
  });
  const pending = local.status === 'pending';
  const done = local.status === 'executed' || local.status === 'approved';
  return (
    <View testID={`card-action-${local.id}`} style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }, shadow.card]}>
      <View style={styles.rowBetween}>
        <AppText variant="overline" color="ink3">
          Needs your OK
        </AppText>
        <Pill label={`${local.risk} risk`} tone={RISK_TONE[local.risk] ?? 'ok'} />
      </View>
      <AppText variant="bodyStrong">{local.title}</AppText>
      <AppText variant="label" color="ink3">
        {local.summary}
      </AppText>
      {pending ? (
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Button
              testID={`button-approve-${local.id}`}
              label="Approve"
              icon="check"
              size="sm"
              loading={decide.isPending && decide.variables?.data.decision === 'approve'}
              disabled={decide.isPending}
              onPress={() => decide.mutate({ id: local.id, data: { decision: 'approve' } })}
            />
          </View>
          <Button
            testID={`button-reject-${local.id}`}
            label="Not now"
            icon="x"
            size="sm"
            variant="outline"
            disabled={decide.isPending}
            onPress={() => decide.mutate({ id: local.id, data: { decision: 'reject' } })}
          />
        </View>
      ) : (
        <View style={[styles.result, { backgroundColor: done ? c.okSoft : local.status === 'failed' ? c.brandSoft : c.subtle }]}>
          <Feather name={local.status === 'rejected' || local.status === 'failed' ? 'x' : 'check'} size={13} color={done ? c.ok : local.status === 'failed' ? c.brandInk : c.ink2} />
          <AppText variant="caption" weight="semibold" style={{ color: done ? c.ok : local.status === 'failed' ? c.brandInk : c.ink2, flexShrink: 1 }}>
            {statusLabel(local.status)}
            {local.result ? ` · ${local.result}` : ''}
          </AppText>
        </View>
      )}
      {err ? (
        <AppText variant="caption" color="brandInk">
          {err}
        </AppText>
      ) : null}
    </View>
  );
}

function statusLabel(s: string) {
  return { executed: 'Done', approved: 'Approved', rejected: 'Declined', failed: 'Failed', pending: 'Waiting' }[s] ?? s;
}

export function TriageCard({ triage }: { triage: TriageResult }) {
  const u = urgency[triage.urgency] ?? urgency.routine!;
  const tone = toneColors[u.tone];
  return (
    <View testID="card-triage" style={[styles.triage, { backgroundColor: tone.bg }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Feather name="activity" size={14} color={tone.fg} />
        <AppText variant="label" weight="semibold" style={{ color: tone.fg }}>
          {u.label}
        </AppText>
      </View>
      <AppText variant="label" color="ink">
        {triage.recommendedAction}
      </AppText>
      {triage.redFlags?.length ? (
        <AppText variant="caption" color="ink2">
          Watch for: {triage.redFlags.join(', ')}
        </AppText>
      ) : null}
    </View>
  );
}

export function VisitRequestedCard({ appointment }: { appointment: Appointment }) {
  const c = useColors();
  return (
    <View testID={`card-call-appointment-${appointment.id}`} style={[styles.card, { backgroundColor: c.okSoft, borderColor: c.okSoft }]}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
        <View style={[styles.icon, { backgroundColor: c.surface }]}>
          <Feather name="calendar" size={18} color={c.ok} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="overline" style={{ color: c.ok }}>
            Visit requested
          </AppText>
          <AppText variant="bodyStrong">{appointment.organizationName}</AppText>
          <AppText variant="label" color="ink2">
            {formatDateTime(appointment.startsAt)}
            {appointment.reason ? ` · ${appointment.reason}` : ''}
          </AppText>
          <AppText variant="caption" color="ink3">
            The hospital will confirm it. You will see it under Care.
          </AppText>
        </View>
      </View>
    </View>
  );
}

/** One card from a live call. */
export function CallCardView({ card, onDecided }: { card: CallCard; onDecided: (a: AgentAction) => void }) {
  const c = useColors();
  switch (card.kind) {
    case 'action':
      return <ActionCard key={`${card.action.id}-${card.action.status}`} action={card.action} onDecided={onDecided} />;
    case 'triage':
      return <TriageCard triage={card.triage} />;
    case 'appointment':
      return <VisitRequestedCard appointment={card.appointment} />;
    case 'hospitals':
      return (
        <View testID="card-call-hospitals" style={{ gap: space.sm }}>
          <AppText variant="overline" color="ink3">
            Nearby{card.locationSource === 'gps' ? ' you' : ''}
          </AppText>
          {card.hospitals.length ? (
            card.hospitals.slice(0, 3).map((h, i) => <HospitalCard key={h.id} hospital={h} index={i} />)
          ) : (
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }]}>
              <AppText variant="label" color="ink3">
                No hospitals found nearby.
              </AppText>
            </View>
          )}
        </View>
      );
    case 'emergency':
      return (
        <PressableScale
          testID="card-call-emergency"
          onPress={() => router.push({ pathname: '/sos', params: { emergencyId: String(card.emergencyId) } })}
          style={[styles.sos, { backgroundColor: c.brandDeep }]}
        >
          <Feather name="alert-triangle" size={22} color="#fff" />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong" style={{ color: '#fff' }}>
              SOS raised
            </AppText>
            <AppText variant="caption" style={{ color: 'rgba(255,255,255,0.85)' }}>
              {card.hospitalsContacted} hospital{card.hospitalsContacted === 1 ? '' : 's'} alerted. Tap for live status.
            </AppText>
          </View>
          <Feather name="chevron-right" size={18} color="#fff" />
        </PressableScale>
      );
  }
}

const styles = StyleSheet.create({
  card: { padding: space.lg, borderRadius: radius.lg, borderWidth: 1, gap: 6 },
  row: { flexDirection: 'row', gap: space.sm, marginTop: space.sm, alignItems: 'center' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  result: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, marginTop: space.sm },
  triage: { padding: space.md, borderRadius: radius.md, gap: 4 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  sos: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg },
});
