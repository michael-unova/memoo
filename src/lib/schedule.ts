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
