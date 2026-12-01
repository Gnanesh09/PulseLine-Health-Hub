/**
 * The lower part of Home, in the order set by the admin UI editor:
 * offers, family, recent records, hospital requests and "at a glance" numbers.
 * Schedule, quick actions and the Pulse Line stay pinned at the top, like on the website.
 */
import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useListMyCareRequests, useListRecords, type PatientHome, type UiSection } from '@workspace/api-client-react';
import { AppText, Avatar, Card, FadeIn, Pill, PressableScale, SectionHeader } from '@/components/ui';
import { RecordThumb, StatusPill } from '@/components/records/RecordCard';
import { useColors } from '@/hooks/useColors';
import { initials, shortDate } from '@/lib/format';
import { recordType, urgency } from '@/constants/meta';
import { radius, space } from '@/constants/layout';

type Props = { home: PatientHome; section: UiSection };

/** Section types the website pins to the top; the mobile home already shows these in its own layout. */
const PINNED = new Set(['schedule', 'quick_actions', 'pulse_line']);
const DEFAULT_ORDER = ['sponsor_banner', 'family', 'stats', 'records_glance', 'care_requests'];

export function HomeSections({ home, sections }: { home: PatientHome; sections?: UiSection[] }) {
  const list = (sections?.length ? sections : DEFAULT_ORDER.map((t, i) => ({ id: t, type: t, visible: true, order: i })))
    .filter((s) => s.visible && !PINNED.has(s.type) && RENDERERS[s.type])
    .sort((a, b) => a.order - b.order);
  return (
    <>
      {list.map((s, i) => {
        const R = RENDERERS[s.type]!;
        return (
          <FadeIn key={s.id} index={6 + i}>
            <R home={home} section={s} />
          </FadeIn>
        );
      })}
    </>
  );
}

function Offers({ home, section }: Props) {
  const c = useColors();
  if (!home.banners.length) return null;
  const tones: Record<string, string> = { rose: c.tileRose, amber: c.tileSun, sky: c.tileSky, mint: c.tileMint };
  return (
    <View style={styles.block} testID="section-sponsor-banner">
      <SectionHeader title={section.title || 'Offers'} />
      <Card style={{ paddingVertical: space.xs }}>
        {home.banners.slice(0, 3).map((b, i) => (
          <PressableScale
            key={b.id}
            testID={`banner-${b.id}`}
            scaleTo={0.99}
            onPress={b.href ? () => (b.href!.startsWith('http') ? Linking.openURL(b.href!) : router.push(b.href!.replace(/^\/app/, '') as never)) : undefined}
            style={[styles.row, i < Math.min(home.banners.length, 3) - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}
          >
            <View style={[styles.icon, { backgroundColor: tones[b.tone] ?? c.tileSun }]}>
              <Feather name="gift" size={17} color={c.ink} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong" numberOfLines={1}>
                {b.title}
              </AppText>
              <AppText variant="caption" color="ink3" numberOfLines={1}>
                {b.sponsor ?? b.subtitle}
              </AppText>
            </View>
            <AppText variant="label" weight="semibold" color="brandInk">
              {b.cta}
            </AppText>
          </PressableScale>
        ))}
      </Card>
    </View>
  );
}

function Family({ home, section }: Props) {
  const c = useColors();
  const fam = home.family;
  return (
    <View style={styles.block} testID="section-family">
      <SectionHeader title={section.title || 'Family'} />
      <Card testID="button-open-family" onPress={() => router.push('/family')} style={styles.row}>
        {fam.length ? (
          <View style={{ flexDirection: 'row' }}>
            {fam.slice(0, 3).map((f, i) => (
              <View key={f.id} style={{ marginLeft: i ? -10 : 0, borderRadius: 22, borderWidth: 2, borderColor: c.surface }}>
                <Avatar label={initials(f.name)} size={38} tone={i % 2 ? 'sun' : 'brand'} />
              </View>
            ))}
          </View>
        ) : (
          <View style={[styles.icon, { backgroundColor: c.subtle }]}>
            <Feather name="user-plus" size={17} color={c.ink2} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {fam.length ? fam.map((f) => f.name.split(' ')[0]).join(', ') : 'Add family'}
          </AppText>
          <AppText variant="caption" color="ink3">
            {fam.length ? `${fam.length} ${fam.length === 1 ? 'member' : 'members'}` : 'Link a parent, spouse or child'}
          </AppText>
        </View>
        <Feather name="chevron-right" size={18} color={c.ink3} />
      </Card>
    </View>
  );
}

function Stats({ home, section }: Props) {
  const s = home.stats;
  const cells = [
    { label: 'On track', v: `${Math.round(s.adherencePercent)}%`, id: 'stat-adherence' },
    { label: 'Records', v: s.records, id: 'stat-records' },
    { label: 'Medicines', v: s.activeMedications, id: 'stat-medicines' },
    { label: 'Visits', v: s.visits, id: 'stat-visits' },
  ];
  return (
    <View style={styles.block} testID="section-stats">
      <SectionHeader title={section.title || 'At a glance'} />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {cells.map((x) => (
          <Card key={x.id} style={styles.stat}>
            <AppText variant="heading" testID={x.id}>
              {x.v}
            </AppText>
            <AppText variant="caption" color="ink3" numberOfLines={1}>
              {x.label}
            </AppText>
          </Card>
        ))}
      </View>
    </View>
  );
}

function RecordsGlance({ section }: Props) {
  const c = useColors();
  const { data } = useListRecords();
  const recs = (data ?? []).slice(0, 3);
  return (
    <View style={styles.block} testID="section-records-glance">
      <SectionHeader title={section.title || 'Recent records'} action="See all" onAction={() => router.push('/records')} />
      {recs.length ? (
        <Card style={{ paddingVertical: space.xs }}>
          {recs.map((r, i) => (
            <PressableScale
              key={r.id}
              testID={`link-record-${r.id}`}
              scaleTo={0.99}
              onPress={() => router.push(`/records/${r.id}`)}
              style={[styles.row, i < recs.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}
            >
              <RecordThumb record={r} size={42} />
              <View style={{ flex: 1 }}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {r.title}
                </AppText>
                <AppText variant="caption" color="ink3" numberOfLines={1}>
                  {(recordType[r.recordType] ?? recordType.other!).label} · {shortDate(r.recordDate ?? r.createdAt)}
                </AppText>
              </View>
              {r.status !== 'ready' ? <StatusPill status={r.status} /> : null}
            </PressableScale>
          ))}
        </Card>
      ) : (
        <Card testID="link-upload-first" onPress={() => router.push('/records/new')} style={styles.row}>
          <View style={[styles.icon, { backgroundColor: c.brandSoft }]}>
            <Feather name="upload" size={17} color={c.brandInk} />
          </View>
          <AppText variant="bodyStrong" style={{ flex: 1 }}>
            Upload your first record
          </AppText>
          <Feather name="chevron-right" size={18} color={c.ink3} />
        </Card>
      )}
    </View>
  );
}

const CARE_STATUS: Record<string, string> = { new: 'Sent', acknowledged: 'Seen by hospital', scheduled: 'Visit booked', resolved: 'Resolved', escalated: 'Escalated' };

function CareRequests({ section }: Props) {
  const c = useColors();
  const { data } = useListMyCareRequests();
  const reqs = (data ?? []).slice(0, 2);
  if (!reqs.length) return null;
  return (
    <View style={styles.block} testID="section-care-requests">
      <SectionHeader title={section.title || 'Hospital requests'} action="See all" onAction={() => router.push('/care')} />
      <Card style={{ paddingVertical: space.xs }}>
        {reqs.map((r, i) => {
          const u = r.triage ? urgency[r.triage.urgency] : undefined;
          return (
            <PressableScale
              key={r.id}
              testID={`link-care-${r.id}`}
              scaleTo={0.99}
              onPress={() => router.push('/care')}
              style={[styles.row, i < reqs.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}
            >
              <View style={[styles.icon, { backgroundColor: c.infoSoft }]}>
                <Feather name="activity" size={17} color={c.info} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {r.message}
                </AppText>
                <AppText variant="caption" color="ink3" numberOfLines={1}>
                  {CARE_STATUS[r.status] ?? r.status}
                  {r.organizationName ? ` · ${r.organizationName}` : ''}
                </AppText>
              </View>
              {u ? <Pill label={u.label} tone={u.tone === 'sun' ? 'warn' : u.tone} /> : null}
            </PressableScale>
          );
        })}
      </Card>
    </View>
  );
}

const RENDERERS: Record<string, (p: Props) => React.ReactNode> = {
  sponsor_banner: Offers,
  family: Family,
  stats: Stats,
  records_glance: RecordsGlance,
  care_requests: CareRequests,
};

const styles = StyleSheet.create({
  block: { gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10 },
  icon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 4, paddingVertical: space.md, borderRadius: radius.md },
});
