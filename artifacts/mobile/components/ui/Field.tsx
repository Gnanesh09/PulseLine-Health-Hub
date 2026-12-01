import React, { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { fonts } from '@/constants/typography';
import { radius } from '@/constants/layout';
import { AppText } from './AppText';

type Props = TextInputProps & {
  label?: string;
  icon?: keyof typeof Feather.glyphMap;
  error?: string | null;
};

/** Labelled text input with focus ring and inline error. */
export function Field({ label, icon, error, style, multiline, ...rest }: Props) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <AppText variant="label" color="ink2">
          {label}
        </AppText>
      ) : null}
      <View
        style={[
          styles.box,
          multiline && { height: undefined, minHeight: 96, alignItems: 'flex-start', paddingVertical: 12 },
          {
            backgroundColor: c.surface,
            borderColor: error ? c.brand : focused ? c.ink : c.line,
          },
        ]}
      >
        {icon ? <Feather name={icon} size={17} color={c.ink3} style={multiline ? { marginTop: 2 } : null} /> : null}
        <TextInput
          {...rest}
          multiline={multiline}
          placeholderTextColor={c.ink3}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[styles.input, { color: c.ink, fontFamily: fonts.regular }, multiline && { textAlignVertical: 'top' }, style]}
        />
      </View>
      {error ? (
        <AppText variant="caption" color="brandInk">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    height: 52,
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  input: { flex: 1, fontSize: 15, paddingVertical: 0, outlineStyle: 'none' } as object,
});
