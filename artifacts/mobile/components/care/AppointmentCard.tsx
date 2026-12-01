import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { Appointment } from '@workspace/api-client-react';
import { AppText, Pill } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { appointmentStatus } from '@/constants/meta';
import { radius, space } from '@/constants/layout';
import { time, weekdayShort } from '@/lib/format';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Upcoming visit: a date block on the left, hospital and status on the right. */
export function AppointmentCard({ appt }: { appt: Appointment }) {
  const c = useColors();
  const d = new Date(appt.startsAt);
  const st = appointmentStatus[appt.status] ?? { label: appt.status, tone: 'neutral' as const };
  return (
    <View testID={`appointment-${appt.id}`} style={[styles.card, { backgroundColor: c.surface }]}>
      <View style={[styles.date, { backgroundColor: c.night }]}>
        <AppText variant="caption" style={{ color: 'rgba(255,255,255,0.7)' }}>
          {MONTHS[d.getMonth()]}
        </AppText>
        <AppText variant="title" style={{ color: '#fff', lineHeight: 28 }}>
          {d.getDate()}
        </AppText>
        <AppText variant="caption" style={{ color: c.sun }}>
          {weekdayShort(d)}
        </AppText>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {appt.organizationName}
        </AppText>
        <AppText variant="caption" color="ink3" numberOfLines={1}>
          {time(appt.startsAt)}
          {appt.reason ? ` · ${appt.reason}` : ''}
        </AppText>
        <Pill label={st.label} tone={st.tone} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg, alignItems: 'center' },
  date: { width: 62, borderRadius: 18, alignItems: 'center', paddingVertical: 10 },
});
