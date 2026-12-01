/**
 * PulseLine colours. Mirrors the in-app palette of the web app
 * (artifacts/web/src/app/globals.css) so phone and web look like one product.
 *
 * Change a colour here and every screen picks it up through useColors().
 * Light theme only.
 */

const palette = {
  // Brand
  brand: '#f53b2a',
  brandInk: '#c4281a',
  brandSoft: '#fff1ee',
  brandDeep: '#a81f12',
  sun: '#ffc83d',
  sunSoft: '#fff6dc',

  // Surfaces
  canvas: '#faf7f5',
  surface: '#ffffff',
  subtle: '#f6f1ed',
  line: '#eee5df',
  lineStrong: '#e2d6ce',

  // Text
  ink: '#231f24',
  ink2: '#574e54',
  ink3: '#756b71',
  inkInverse: '#ffffff',

  // Status
  ok: '#1f7a4d',
  okSoft: '#e7f5ed',
  warn: '#845600',
  warnSoft: '#fff4d6',
  info: '#1f5f8f',
  infoSoft: '#e5f0fa',

  // Pastel tiles (used behind illustrations)
  tileRose: '#ffe7e2',
  tileSun: '#fff1c9',
  tileMint: '#e3f4ea',
  tileSky: '#e4eef9',
  tileSand: '#f3ebe4',

  // Dark surfaces (tab bar, SOS card)
  night: '#231f24',
  night2: '#3a3339',
  overlay: 'rgba(35, 31, 36, 0.45)',
};

const colors = {
  light: {
    ...palette,

    // Semantic aliases used by scaffold components (ErrorFallback etc.)
    text: palette.ink,
    tint: palette.brand,
    background: palette.canvas,
    foreground: palette.ink,
    card: palette.surface,
    cardForeground: palette.ink,
    primary: palette.brand,
    primaryForeground: '#ffffff',
    secondary: palette.subtle,
    secondaryForeground: palette.ink,
    muted: palette.subtle,
    mutedForeground: palette.ink3,
    accent: palette.brandSoft,
    accentForeground: palette.brandInk,
    destructive: palette.brandInk,
    destructiveForeground: '#ffffff',
    border: palette.line,
    input: palette.lineStrong,
  },

  radius: 16,
};

export type Palette = typeof colors.light;
export default colors;
