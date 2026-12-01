import colors from '@/constants/colors';

/**
 * Returns the PulseLine colour tokens. The app is light-only by design,
 * so this never switches to a dark palette.
 */
export function useColors() {
  return { ...colors.light, radius: colors.radius };
}
