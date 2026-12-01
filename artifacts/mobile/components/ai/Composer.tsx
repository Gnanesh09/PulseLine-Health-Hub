import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { fonts } from '@/constants/typography';
import { radius, shadow, space } from '@/constants/layout';

/** Text box with send button and a mic button that opens the voice screen. */
export function Composer({ onSend, onVoice, busy }: { onSend: (text: string) => void; onVoice: () => void; busy: boolean }) {
  const c = useColors();
  const [text, setText] = useState('');
  const canSend = text.trim().length > 0 && !busy;

  const send = () => {
    if (!canSend) return;
    onSend(text.trim());
    setText('');
  };

  return (
    <View style={[styles.box, { backgroundColor: c.surface }, shadow.card]}>
      <TextInput
        testID="input-chat"
        value={text}
        onChangeText={setText}
        placeholder="Ask about your health..."
        placeholderTextColor={c.ink3}
        style={[styles.input, { color: c.ink, fontFamily: fonts.regular }]}
        multiline
        onSubmitEditing={send}
        blurOnSubmit
        returnKeyType="send"
      />
      {canSend ? (
        <PressableScale testID="button-send" onPress={send} style={[styles.btn, { backgroundColor: c.brand }]}>
          <Feather name="arrow-up" size={19} color="#fff" />
        </PressableScale>
      ) : (
        <PressableScale testID="button-voice" onPress={onVoice} style={[styles.btn, { backgroundColor: c.night }]}>
          <Feather name="mic" size={18} color="#fff" />
        </PressableScale>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    borderRadius: radius.xl,
    paddingLeft: 18,
    paddingRight: 6,
    paddingVertical: 6,
  },
  input: { flex: 1, fontSize: 15, maxHeight: 110, paddingVertical: 10, outlineStyle: 'none' } as object,
  btn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
