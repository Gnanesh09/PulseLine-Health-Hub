/**
 * 3D illustrations used across the app. Swap a PNG in
 * assets/images/illustrations/ and every screen that uses it updates.
 */
export const illustrations = {
  heart: require('@/assets/images/illustrations/hero-pulse.png'),
  records: require('@/assets/images/illustrations/records.png'),
  ai: require('@/assets/images/illustrations/ai.png'),
  care: require('@/assets/images/illustrations/care.png'),
  sos: require('@/assets/images/illustrations/sos.png'),
  pills: require('@/assets/images/illustrations/pills.png'),
  calendar: require('@/assets/images/illustrations/calendar.png'),
  family: require('@/assets/images/illustrations/family.png'),
  scan: require('@/assets/images/illustrations/scan.png'),
} as const;

export type IllustrationName = keyof typeof illustrations;
