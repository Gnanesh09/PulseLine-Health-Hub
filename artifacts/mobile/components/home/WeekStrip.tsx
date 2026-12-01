import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { AppText, PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { sameDay, weekOf, weekdayShort } from '@/lib/format';
import { radius, shadow } from '@/constants/layout';

/** Mon-Sun pills. The selected day turns dark; dots show days with plans. */
export function WeekStrip({ selected, onSelect, busyDays }: { selected: Date; onSelect: (d: Date) => void; busyDays: Set<string> }) {
  const c = useColors();
  const today = new Date();
  const days = weekOf(today);

  return (
    <View style={styles.row}>
      {days.map((d) => {
        const active = sameDay(d, selected);
        const isToday = sameDay(d, today);
        const busy = busyDays.has(d.toDateString());
        return (
          <PressableScale key={d.toISOString()} testID={`day-${d.getDate()}`} onPress={() => onSelect(d)} style={{ flex: 1 }}>
            <Animated.View
              layout={LinearTransition.springify()}
              style={[
                styles.pill,
                active ? [{ backgroundColor: c.night }, shadow.float] : { backgroundColor: c.surface },
              ]}
            >
              <AppText variant="caption" style={{ color: active ? 'rgba(255,255,255,0.7)' : c.ink3 }}>
                {weekdayShort(d)}
              </AppText>
              <AppText variant="heading" style={{ color: active ? '#fff' : isToday ? c.brand : c.ink }}>
                {d.getDate()}
              </AppText>
              <View style={[styles.dot, { backgroundColor: busy ? (active ? c.sun : c.brand) : 'transparent' }]} />
            </Animated.View>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6 },
  pill: { alignItems: 'center', paddingVertical: 10, borderRadius: radius.pill, gap: 2 },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 2 },
});
