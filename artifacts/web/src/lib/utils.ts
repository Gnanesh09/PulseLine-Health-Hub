import { format } from 'date-fns';
import { twMerge } from 'tailwind-merge';

import { clsx, type ClassValue } from 'clsx';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format an appointment instant in hospital (India) time. All demo hospitals
 * are in Pune, so slot times must not shift with the viewer's browser timezone.
 */
export const HOSPITAL_TIME_ZONE = 'Asia/Kolkata';
export function formatHospitalTime(iso: string, pattern: string): string {
  const wall = new Date(new Date(iso).toLocaleString('en-US', { timeZone: HOSPITAL_TIME_ZONE }));
  return format(wall, pattern);
}
