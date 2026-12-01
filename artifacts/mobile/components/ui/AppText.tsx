import React from 'react';
import { Text, type TextProps, type TextStyle } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { fonts, type, type FontWeightRole, type TypeVariant } from '@/constants/typography';
import type { Palette } from '@/constants/colors';

type ColorKey = keyof Palette;

export type AppTextProps = TextProps & {
  variant?: TypeVariant;
  color?: ColorKey;
  weight?: FontWeightRole;
  align?: TextStyle['textAlign'];
};

/** Every piece of text in the app goes through this, so fonts stay swappable. */
export function AppText({ variant = 'body', color = 'ink', weight, align, style, ...rest }: AppTextProps) {
  const c = useColors();
  return (
    <Text
      {...rest}
      style={[
        type[variant],
        { color: c[color] as string },
        weight ? { fontFamily: fonts[weight] } : null,
        align ? { textAlign: align } : null,
        style,
      ]}
    />
  );
}
