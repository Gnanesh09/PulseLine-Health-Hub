/**
 * Building blocks for the Pulse Line page: the summary strip, one event on
 * the line, and the detail sheet that opens when you tap an event.
 */
import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import type { TimelineEvent } from '@workspace/api-client-react';
import { AppText, Button, PressableScale, useBottomInset } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { timelineKind, toneColors } from '@/constants/meta';
import { radius, space } from '@/constants/layout';
import { shortDate, time } from '@/lib/format';

export function kindOf(kind: string) {
  return timelineKind[kind] ?? { icon: 'activity' as const, tone: 'neutral' as const, label: 'Event' };
}

/** Where tapping "Open" takes you, if the event links to something. */
export function eventTarget(e: TimelineEvent): { href: '/records/[id]' | '/(tabs)/care'; params?: { id: string }; label: string } | null {
  if (e.refType === 'record' && e.refId) return { href: '/records/[id]', params: { id: String(e.refId) }, label: 'Open record' };
  if (e.refType === 'care_request' || e.refType === 'encounter' || e.refType === 'appointment') return { href: '/(tabs)/care', label: 'Open care' };
  return null;
}

/** Numbers across the top: how long the line is and what's on it. */
export function JourneySummary({ events, since }: { events: TimelineEvent[]; since: string | null }) {
  const c = useColors();
  const count = (kinds: string[]) => events.filter((e) => kinds.includes(e.kind)).length;
  const flagged = events.filter((e) => e.severity === 'critical' || e.severity === 'attention').length;
  const stats = [
    { label: 'Events', value: events.length },
    { label: 'Records', value: count(['record', 'lab']) },
    { label: 'Visits', value: count(['visit', 'appointment']) },
    { label: 'To watch', value: flagged, warn: flagged > 0 },
  ];
  return (
    <View testID="card-journey-summary" style={[styles.summary, { backgroundColor: c.surface, borderColor: c.line }]}>
      <View style={styles.summaryTop}>
        <View style={[styles.summaryIcon, { backgroundColor: c.brandSoft }]}>
          <Feather name="activity" size={18} color={c.brandInk} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">Your health story</AppText>
          <AppText variant="caption" color="ink3">
            {since ? `On PulseLine since ${shortDate(since)}` : 'Every report, visit and medicine in order'}
          </AppText>
        </View>
      </View>
      <View style={[styles.stats, { borderTopColor: c.line }]}>
        {stats.map((s, i) => (
          <View key={s.label} style={[styles.stat, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line }]}>
            <AppText variant="title" style={{ color: s.warn ? c.brandInk : c.ink }}>
              {s.value}
            </AppText>
            <AppText variant="caption" color="ink3">
              {s.label}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

/** One stop on the line: date on the left, icon on the rail, details on the right. */
export function JourneyEvent({ event, first, last, onPress }: { event: TimelineEvent; first: boolean; last: boolean; onPress: () => void }) {
  const c = useColors();
  const k = kindOf(event.kind);
  const tone = toneColors[k.tone];
  const d = new Date(event.occurredAt);
  const critical = event.severity === 'critical';
  const attention = event.severity === 'attention';

  return (
    <View style={styles.row}>
      <View style={styles.date}>
        <AppText variant="heading">{d.getDate()}</AppText>
        <AppText variant="caption" color="ink3">
          {d.toLocaleDateString('en-IN', { weekday: 'short' })}
        </AppText>
      </View>

      <View style={styles.rail}>
        <View style={[styles.railLine, { backgroundColor: first ? 'transparent' : c.lineStrong, height: 14 }]} />
        <View style={[styles.node, { backgroundColor: tone.bg, borderColor: critical ? c.brand : attention ? c.sun : c.surface }]}>
          <Feather name={k.icon} size={15} color={tone.fg} />
        </View>
        <View style={[styles.railLine, { flex: 1, backgroundColor: last ? 'transparent' : c.lineStrong }]} />
      </View>

      <PressableScale
        testID={`event-${event.id}`}
        onPress={onPress}
        scaleTo={0.985}
        style={[
          styles.card,
          { backgroundColor: c.surface, borderColor: critical ? c.brand : attention ? '#f3d27a' : c.line },
        ]}
      >
        <View style={styles.cardTop}>
          <AppText variant="caption" weight="semibold" style={{ color: tone.fg }}>
            {k.label.toUpperCase()}
          </AppText>
          <AppText variant="caption" color="ink3">
            {time(event.occurredAt)}
          </AppText>
        </View>
        <AppText variant="bodyStrong" numberOfLines={2}>
          {event.title}
        </AppText>
        {event.description ? (
          <AppText variant="label" color="ink2" numberOfLines={2}>
            {event.description}
          </AppText>
        ) : null}
        {event.organizationName || critical || attention ? (
          <View style={styles.meta}>
            {critical || attention ? (
              <View style={[styles.flag, { backgroundColor: critical ? c.brandSoft : c.warnSoft }]}>
                <Feather name="alert-circle" size={11} color={critical ? c.brandInk : c.warn} />
                <AppText variant="caption" weight="semibold" style={{ color: critical ? c.brandInk : c.warn }}>
                  {critical ? 'Critical' : 'Needs attention'}
                </AppText>
              </View>
            ) : null}
            {event.organizationName ? (
              <View style={styles.org}>
                <Feather name="map-pin" size={11} color={c.ink3} />
                <AppText variant="caption" color="ink3" numberOfLines={1}>
                  {event.organizationName}
                </AppText>
              </View>
            ) : null}
          </View>
        ) : null}
      </PressableScale>
    </View>
  );
}

/** Bottom sheet with the full event. */
export function EventSheet({ event, onClose }: { event: TimelineEvent | null; onClose: () => void }) {
  const c = useColors();
  const bottom = useBottomInset(false);
  const k = event ? kindOf(event.kind) : null;
  const target = event ? eventTarget(event) : null;
  const tone = k ? toneColors[k.tone] : null;

  return (
    <Modal visible={!!event} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable testID="sheet-backdrop" style={[styles.backdrop, { backgroundColor: c.overlay }]} onPress={onClose} />
      {event && k && tone ? (
        <View testID="sheet-event" style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: bottom }]}>
          <View style={[styles.grabber, { backgroundColor: c.lineStrong }]} />
          <View style={styles.sheetHead}>
            <View style={[styles.sheetIcon, { backgroundColor: tone.bg }]}>
              <Feather name={k.icon} size={20} color={tone.fg} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="caption" weight="semibold" style={{ color: tone.fg }}>
                {k.label.toUpperCase()}
              </AppText>
              <AppText variant="caption" color="ink3">
                {shortDate(event.occurredAt)} · {time(event.occurredAt)}
              </AppText>
            </View>
            <PressableScale testID="button-close-sheet" onPress={onClose} style={[styles.close, { backgroundColor: c.subtle }]}>
              <Feather name="x" size={18} color={c.ink} />
            </PressableScale>
          </View>
          <AppText variant="title">{event.title}</AppText>
          {event.severity === 'critical' || event.severity === 'attention' ? (
            <View style={[styles.flag, { backgroundColor: event.severity === 'critical' ? c.brandSoft : c.warnSoft }]}>
              <Feather name="alert-circle" size={12} color={event.severity === 'critical' ? c.brandInk : c.warn} />
              <AppText variant="label" weight="semibold" style={{ color: event.severity === 'critical' ? c.brandInk : c.warn }}>
                {event.severity === 'critical' ? 'Critical' : 'Needs attention'}
              </AppText>
            </View>
          ) : null}
          {event.description ? (
            <AppText variant="body" color="ink2">
              {event.description}
            </AppText>
          ) : null}
          {event.organizationName ? (
            <View style={styles.org}>
              <Feather name="home" size={14} color={c.ink3} />
              <AppText variant="label" color="ink2">
                {event.organizationName}
              </AppText>
            </View>
          ) : null}
          <View style={{ gap: space.sm, marginTop: space.sm }}>
            {target ? (
              <Button
                testID={`button-open-event-${event.id}`}
                label={target.label}
                icon="arrow-right"
                onPress={() => {
                  onClose();
                  router.push(target.params ? { pathname: target.href, params: target.params } : target.href);
                }}
              />
            ) : null}
            <Button
              testID="button-ask-event"
              label="Ask PulseLine about this"
              icon="message-circle"
              variant="outline"
              onPress={() => {
                onClose();
                router.push('/ai');
              }}
            />
          </View>
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  summary: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  summaryIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  stat: { flex: 1, alignItems: 'center', paddingVertical: space.md, gap: 0 },

  row: { flexDirection: 'row', alignItems: 'stretch' },
  date: { width: 40, alignItems: 'center', paddingTop: 14 },
  rail: { width: 40, alignItems: 'center' },
  railLine: { width: 2 },
  node: { width: 34, height: 34, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  card: { flex: 1, borderRadius: radius.md, borderWidth: 1, padding: space.md, gap: 4, marginBottom: space.md },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, marginTop: 2 },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, alignSelf: 'flex-start' },
  org: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },

  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.xl, gap: space.md },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginTop: -space.sm },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  sheetIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
