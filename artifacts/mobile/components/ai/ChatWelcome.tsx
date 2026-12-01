import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { AppText, FadeIn, Illustration, PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { radius, space } from '@/constants/layout';

const STARTERS = [
  { icon: 'file-text' as const, text: 'What did my last report say?' },
  { icon: 'droplet' as const, text: 'Which medicines do I take today?' },
  { icon: 'thermometer' as const, text: 'I have a fever and headache' },
  { icon: 'calendar' as const, text: 'Book a check-up this week' },
];

/** Shown before the first message: hero art, a voice shortcut and starter questions. */
export function ChatWelcome({ onAsk, onVoice }: { onAsk: (t: string) => void; onVoice: () => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.lg }}>
      <FadeIn>
        <LinearGradient colors={[c.tileRose, c.tileSun]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={{ flex: 1, gap: 6 }}>
            <AppText variant="title">Hi, I know your health history.</AppText>
            <AppText variant="label" color="ink2">
              Ask about reports, medicines or symptoms. I answer from your own records.
            </AppText>
          </View>
          <Illustration name="ai" size={110} />
        </LinearGradient>
      </FadeIn>

      <FadeIn index={1}>
        <PressableScale testID="button-talk" onPress={onVoice} style={[styles.voice, { backgroundColor: c.night }]}>
          <View style={[styles.mic, { backgroundColor: c.brand }]}>
            <Feather name="mic" size={18} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong" style={{ color: '#fff' }}>
              Talk instead of typing
            </AppText>
            <AppText variant="caption" style={{ color: 'rgba(255,255,255,0.7)' }}>
              Speak in your language. I reply out loud.
            </AppText>
          </View>
          <Feather name="arrow-right" size={18} color="#fff" />
        </PressableScale>
      </FadeIn>

      <View style={{ gap: space.sm }}>
        <AppText variant="overline" color="ink3">
          TRY ASKING
        </AppText>
        {STARTERS.map((s, i) => (
          <FadeIn key={s.text} index={i + 2}>
            <PressableScale testID={`starter-${i}`} onPress={() => onAsk(s.text)} style={[styles.starter, { backgroundColor: c.surface, borderColor: c.line }]}>
              <Feather name={s.icon} size={16} color={c.brandInk} />
              <AppText variant="bodyStrong" style={{ flex: 1 }}>
                {s.text}
              </AppText>
              <Feather name="arrow-up-right" size={16} color={c.ink3} />
            </PressableScale>
          </FadeIn>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.xl, borderRadius: radius.xl },
  voice: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg },
  mic: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  starter: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: 1 },
});
