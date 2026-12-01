import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetPatientHomeQueryKey,
  getListScheduleQueryKey,
  useDeleteScheduleItem,
  useUpdateScheduleItem,
  type ScheduleItem,
} from '@workspace/api-client-react';
import { AppText, Card, Illustration, PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { scheduleKind, toneColors } from '@/constants/meta';
import { radius, space } from '@/constants/layout';
import { relativeDay, time } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { confirm } from '@/lib/confirm';

/** The plan for the selected day. Tap the circle to mark done, the bin to remove. */
export function DaySchedule({ items, day }: { items: ScheduleItem[]; day: Date }) {
  const c = useColors();
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getListScheduleQueryKey() });
    qc.invalidateQueries({ queryKey: getGetPatientHomeQueryKey() });
  };
  const update = useUpdateScheduleItem({ mutation: { onSuccess: refresh } });
  const del = useDeleteScheduleItem({ mutation: { onSuccess: refresh } });
  const remove = async (it: ScheduleItem) => {
    if (await confirm('Remove from plan?', it.title, 'Remove')) {
      haptic.press();
      del.mutate({ id: it.id });
    }
  };

  if (!items.length) {
    return (
      <Card style={styles.empty}>
        <Illustration name="calendar" size={64} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">Nothing planned {relativeDay(day).toLowerCase()}</AppText>
          <AppText variant="caption" color="ink3">
            Medicines and visits from your doctors show up here.
          </AppText>
        </View>
      </Card>
    );
  }

  return (
    <Card style={{ paddingVertical: space.sm }}>
      {items.map((it, i) => {
        const meta = scheduleKind[it.kind] ?? scheduleKind.task!;
        const tone = toneColors[meta.tone];
        const done = it.status === 'done';
        return (
          <Animated.View
            key={it.id}
            layout={LinearTransition}
            style={[styles.row, i < items.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}
          >
            <View style={[styles.kind, { backgroundColor: tone.bg }]}>
              <Feather name={meta.icon} size={17} color={tone.fg} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText
                variant="bodyStrong"
                numberOfLines={1}
                style={done ? { textDecorationLine: 'line-through', color: c.ink3 } : null}
              >
                {it.title}
              </AppText>
              <AppText variant="caption" color="ink3" numberOfLines={1}>
                {time(it.dueAt)}
                {it.detail ? `  ·  ${it.detail}` : ''}
              </AppText>
            </View>
            <PressableScale testID={`button-delete-schedule-${it.id}`} hitSlop={8} onPress={() => remove(it)} style={styles.bin}>
              <Feather name="trash-2" size={15} color={c.ink3} />
            </PressableScale>
            <PressableScale
              testID={`toggle-schedule-${it.id}`}
              hitSlop={8}
              onPress={() => {
                if (!done) haptic.success();
                update.mutate({ id: it.id, data: { status: done ? 'pending' : 'done' } });
              }}
              style={[styles.check, done ? { backgroundColor: c.ok, borderColor: c.ok } : { borderColor: c.lineStrong }]}
            >
              {done ? <Feather name="check" size={15} color="#fff" /> : null}
            </PressableScale>
          </Animated.View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  empty: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  kind: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  bin: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  check: { width: 28, height: 28, borderRadius: radius.pill, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
