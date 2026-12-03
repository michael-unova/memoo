import type { EventKind } from './catalog';
import { isoDate } from './time';

/** A one-tap schedule type, like "Shift 11:00 to 20:00" or "Day off". */
export interface Preset {
  id: string;
  label: string;
  kind: 'shift' | 'off' | 'leave';
  start: string;
  end: string;
}

/** My usual week: one preset id (or nothing) for Monday to Sunday. */
export interface ScheduleConfig {
  presets: Preset[];
  week: (string | null)[];
}

export const SCHEDULE_KINDS: EventKind[] = ['shift', 'off', 'leave'];
export const MAX_PRESETS = 6;

export const DEFAULT_PRESETS: Preset[] = [
  { id: 'shift', label: 'Shift', kind: 'shift', start: '11:00', end: '20:00' },
  { id: 'early', label: 'Early shift', kind: 'shift', start: '07:00', end: '16:00' },
  { id: 'off', label: 'Day off', kind: 'off', start: '', end: '' },
  { id: 'leave', label: 'Leave', kind: 'leave', start: '', end: '' },
];

export const DEFAULT_CONFIG: ScheduleConfig = {
  presets: DEFAULT_PRESETS,
  week: ['shift', 'shift', 'shift', 'shift', 'shift', 'off', 'off'],
};

export function presetLabel(p: Preset): string {
  return p.kind === 'shift' && p.start ? `${p.label} ${p.start} to ${p.end}` : p.label;
}

interface Existing {
  id: string;
  date: string;
  kind: EventKind;
}

export interface NewScheduleEvent {
  title: string;
  date: string;
  start: string;
  end: string;
  kind: EventKind;
}

/** What to delete and create so each day gets exactly this preset (or no schedule when preset is null). */
export function scheduleOps(days: string[], preset: Preset | null, existing: Existing[]): { remove: string[]; add: NewScheduleEvent[] } {
  const set = new Set(days);
  const remove = existing.filter((e) => set.has(e.date) && SCHEDULE_KINDS.includes(e.kind)).map((e) => e.id);
  const add = preset ? [...set].sort().map((date) => ({ title: preset.label, date, start: preset.kind === 'shift' ? preset.start : '', end: preset.kind === 'shift' ? preset.end : '', kind: preset.kind as EventKind })) : [];
  return { remove, add };
}

/** Days of a month (from `fromDate` on) that have no schedule yet, grouped by the preset of the usual week. */
export function fillMonthPlan(year: number, month: number, cfg: ScheduleConfig, existing: Existing[], fromDate: string): Map<string, string[]> {
  const taken = new Set(existing.filter((e) => SCHEDULE_KINDS.includes(e.kind)).map((e) => e.date));
  const plan = new Map<string, string[]>();
  const days = new Date(year, month + 1, 0).getDate();
  for (let d = 1; d <= days; d++) {
    const date = new Date(year, month, d);
    const iso = isoDate(date);
    if (iso < fromDate || taken.has(iso)) continue;
    const pid = cfg.week[(date.getDay() + 6) % 7];
    if (!pid || !cfg.presets.some((p) => p.id === pid)) continue;
    plan.set(pid, [...(plan.get(pid) ?? []), iso]);
  }
  return plan;
}

/* One week at a time, Sunday to Saturday. */

/** The Sunday that starts the week of `d`. */
export function weekStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** The 7 dates (YYYY-MM-DD) of the week starting on `start`. */
export function weekDays(start: Date): string[] {
  return Array.from({ length: 7 }, (_, i) => isoDate(addDays(start, i)));
}

interface Scheduled extends Existing {
  title: string;
  start: string;
  end: string;
}

/** Copies the schedule (shift, day off, leave) of one week onto another, day by day. */
export function copyWeekOps(events: Scheduled[], fromStart: Date, toStart: Date): { remove: string[]; add: NewScheduleEvent[] } {
  const from = weekDays(fromStart);
  const to = weekDays(toStart);
  const remove = events.filter((e) => to.includes(e.date) && SCHEDULE_KINDS.includes(e.kind)).map((e) => e.id);
  const add = events
    .filter((e) => from.includes(e.date) && SCHEDULE_KINDS.includes(e.kind))
    .map((e) => ({ title: e.title, date: to[from.indexOf(e.date)], start: e.start, end: e.end, kind: e.kind }));
  return { remove, add };
}

/** Builds a whole week: every day works these hours except the days off. */
export function weekPlan(start: Date, hours: { start: string; end: string; label: string }, daysOff: boolean[]): NewScheduleEvent[] {
  return weekDays(start).map((date, i) =>
    daysOff[i] ? { title: 'Day off', date, start: '', end: '', kind: 'off' as EventKind } : { title: hours.label, date, start: hours.start, end: hours.end, kind: 'shift' as EventKind },
  );
}

/** "Working now · until 16:00", "Starts at 13:00", "Day off today"... from today's schedule. */
export function workStatus(today: { kind: EventKind; start: string; end: string } | undefined, now: Date): string {
  if (!today) return '';
  if (today.kind === 'off') return 'Day off today';
  if (today.kind === 'leave') return 'On leave today';
  if (today.kind !== 'shift' || !today.start || !today.end) return '';
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const overnight = today.end <= today.start;
  if (hm < today.start && !(overnight && hm < today.end)) return `Starts at ${today.start} today`;
  if (overnight || hm < today.end) return `Working now · until ${today.end}`;
  return `Finished at ${today.end} today`;
}
