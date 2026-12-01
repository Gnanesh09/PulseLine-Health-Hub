/** Spacing, radius, shadows and motion presets shared by every screen. */
import { Platform } from 'react-native';

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  page: 20,
} as const;

export const radius = {
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
} as const;

export const shadow = {
  card: Platform.select({
    web: { boxShadow: '0 1px 2px rgba(35,31,36,0.04), 0 6px 18px -8px rgba(35,31,36,0.12)' },
    default: {
      shadowColor: '#231f24',
      shadowOpacity: 0.07,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 2,
    },
  }),
  float: Platform.select({
    web: { boxShadow: '0 16px 36px -14px rgba(35,31,36,0.38)' },
    default: {
      shadowColor: '#231f24',
      shadowOpacity: 0.22,
      shadowRadius: 22,
      shadowOffset: { width: 0, height: 12 },
      elevation: 8,
    },
  }),
  brand: Platform.select({
    web: { boxShadow: '0 18px 36px -16px rgba(245,59,42,0.55)' },
    default: {
      shadowColor: '#f53b2a',
      shadowOpacity: 0.32,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 12 },
      elevation: 6,
    },
  }),
} as const;

/** Spring + timing presets for Reanimated. */
export const motion = {
  spring: { damping: 18, stiffness: 220, mass: 0.9 },
  softSpring: { damping: 22, stiffness: 140 },
  enterDelayStep: 60,
} as const;

/** Height of the floating tab bar, used to pad scroll content. */
export const TAB_BAR_HEIGHT = 68;
export const TAB_BAR_BOTTOM_GAP = 14;
