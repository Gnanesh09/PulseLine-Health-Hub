/**
 * Labels, icons and colours for the different kinds of health data.
 * One place to rename a record type or change its colour.
 */
import type { Feather } from '@expo/vector-icons';
import type { IllustrationName } from './illustrations';

type Icon = keyof typeof Feather.glyphMap;
type Tone = 'brand' | 'sun' | 'ok' | 'info' | 'neutral';

export const toneColors: Record<Tone, { bg: string; fg: string }> = {
  brand: { bg: '#fff1ee', fg: '#c4281a' },
  sun: { bg: '#fff4d6', fg: '#845600' },
  ok: { bg: '#e7f5ed', fg: '#1f7a4d' },
  info: { bg: '#e5f0fa', fg: '#1f5f8f' },
  neutral: { bg: '#f6f1ed', fg: '#574e54' },
};

export const scheduleKind: Record<string, { label: string; icon: Icon; tone: Tone }> = {
  medication: { label: 'Medicine', icon: 'droplet', tone: 'brand' },
  appointment: { label: 'Visit', icon: 'calendar', tone: 'info' },
  test: { label: 'Test', icon: 'thermometer', tone: 'sun' },
  task: { label: 'Task', icon: 'check-square', tone: 'neutral' },
  activity: { label: 'Activity', icon: 'sun', tone: 'ok' },
};

export const recordType: Record<string, { label: string; icon: Icon; tone: Tone; art: IllustrationName }> = {
  prescription: { label: 'Prescription', icon: 'file-text', tone: 'brand', art: 'pills' },
  lab_report: { label: 'Lab report', icon: 'bar-chart-2', tone: 'info', art: 'records' },
  imaging: { label: 'Scan', icon: 'aperture', tone: 'neutral', art: 'scan' },
  discharge_summary: { label: 'Discharge', icon: 'log-out', tone: 'sun', art: 'care' },
  insurance: { label: 'Insurance', icon: 'shield', tone: 'ok', art: 'records' },
  other: { label: 'Other', icon: 'paperclip', tone: 'neutral', art: 'records' },
};
export const RECORD_TYPES = Object.keys(recordType) as (keyof typeof recordType)[];

export const timelineKind: Record<string, { icon: Icon; tone: Tone; label: string }> = {
  signup: { icon: 'flag', tone: 'brand', label: 'Joined' },
  record: { icon: 'file-text', tone: 'info', label: 'Record' },
  visit: { icon: 'home', tone: 'ok', label: 'Visit' },
  medication: { icon: 'droplet', tone: 'brand', label: 'Medicine' },
  diagnosis: { icon: 'clipboard', tone: 'sun', label: 'Diagnosis' },
  lab: { icon: 'bar-chart-2', tone: 'info', label: 'Lab' },
  care_request: { icon: 'message-square', tone: 'neutral', label: 'Care request' },
  ai_insight: { icon: 'zap', tone: 'sun', label: 'Insight' },
  family: { icon: 'users', tone: 'ok', label: 'Family' },
  milestone: { icon: 'award', tone: 'sun', label: 'Milestone' },
  emergency: { icon: 'alert-triangle', tone: 'brand', label: 'Emergency' },
  appointment: { icon: 'calendar', tone: 'info', label: 'Appointment' },
};

/** Filter groups on the Pulse Line page. Each group covers one or more event kinds. */
export const timelineFilters: { key: string; label: string; kinds: string[] }[] = [
  { key: 'all', label: 'All', kinds: [] },
  { key: 'records', label: 'Records & labs', kinds: ['record', 'lab'] },
  { key: 'visits', label: 'Visits', kinds: ['visit', 'appointment', 'care_request'] },
  { key: 'meds', label: 'Medicines', kinds: ['medication'] },
  { key: 'health', label: 'Diagnoses', kinds: ['diagnosis', 'emergency'] },
  { key: 'insights', label: 'Insights', kinds: ['ai_insight', 'milestone', 'signup', 'family'] },
];

export const urgency: Record<string, { label: string; tone: Tone }> = {
  emergency: { label: 'Emergency', tone: 'brand' },
  urgent: { label: 'Urgent', tone: 'sun' },
  routine: { label: 'Routine', tone: 'info' },
  self_care: { label: 'Self care', tone: 'ok' },
};

export const appointmentStatus: Record<string, { label: string; tone: 'brand' | 'ok' | 'warn' | 'neutral' | 'info' }> = {
  requested: { label: 'Waiting for hospital', tone: 'warn' },
  confirmed: { label: 'Confirmed', tone: 'ok' },
  declined: { label: 'Declined', tone: 'brand' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export const findingFlag: Record<string, { label: string; tone: 'ok' | 'warn' | 'brand' | 'info' }> = {
  normal: { label: 'Normal', tone: 'ok' },
  high: { label: 'High', tone: 'warn' },
  low: { label: 'Low', tone: 'info' },
  critical: { label: 'Critical', tone: 'brand' },
};
