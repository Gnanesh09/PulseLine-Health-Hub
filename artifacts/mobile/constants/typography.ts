/**
 * Fonts live here, and only here.
 *
 * To switch the whole app to another Google Font:
 *   1. pnpm --filter @workspace/mobile add -D @expo-google-fonts/<font-name>
 *   2. Replace the import below and the four entries in `fontAssets`.
 *   3. Point `fonts.regular/medium/semibold/bold` at the new names.
 * Nothing else in the app needs to change: every <Text> uses these roles.
 */
import {
  GoogleSans_400Regular,
  GoogleSans_500Medium,
  GoogleSans_600SemiBold,
  GoogleSans_700Bold,
} from '@expo-google-fonts/google-sans';

/** Loaded once in app/_layout.tsx (splash screen waits for them). */
export const fontAssets = {
  GoogleSans_400Regular,
  GoogleSans_500Medium,
  GoogleSans_600SemiBold,
  GoogleSans_700Bold,
};

export const fonts = {
  regular: 'GoogleSans_400Regular',
  medium: 'GoogleSans_500Medium',
  semibold: 'GoogleSans_600SemiBold',
  bold: 'GoogleSans_700Bold',
} as const;

export type FontWeightRole = keyof typeof fonts;

/** Type scale. Sizes are in points. */
export const type = {
  display: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 38, letterSpacing: -0.6 },
  title: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.4 },
  heading: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.2 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  bodyStrong: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21 },
  label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 17 },
  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  overline: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14, letterSpacing: 0.8 },
} as const;

export type TypeVariant = keyof typeof type;
