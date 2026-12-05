/* My space helpers: tasks, reminders and notes. */
import { isoOf, parseIso } from './money';

export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';
export type RemindWhen = 'none' | 'at' | '15' | '60';

export interface TaskLite {
  id: string;
  title: string;
  due: string | null;
  time: string | null;
  beforeShift: boolean;
  repeat: Repeat;
  remind: RemindWhen;
  list: string;
  done: boolean;
  doneAt: number | null;
  createdAt: number | null;
}

export const NOTE_COLORS = ['#FFFDF9', '#FDF3C7', '#D7EFE8', '#E8E1F7', '#FDE7D3', '#DCE8F5', '#FCE7F3'];
export const DEFAULT_LISTS = ['Work', 'Personal'];
export const LIST_COLORS: Record<string, { bg: string; fg: string }> = {
  Work: { bg: '#DCE8F5', fg: '#1E4E8C' },
  Personal: { bg: '#FCE7F3', fg: '#9D174D' },
};
export function listColor(name: string): { bg: string; fg: string } {
  return LIST_COLORS[name] ?? { bg: '#E8E1F7', fg: '#4C2F99' };
}

export function addDaysIso(iso: string, n: number): string {
  const d = parseIso(iso);
  d.setDate(d.getDate() + n);
  return isoOf(d);
}

/** Next due date after finishing a repeating task. */
export function nextDue(due: string, repeat: Repeat, today: string): string | null {
  if (repeat === 'none') return null;
  let next = due;
  const step = () => {
    if (repeat === 'daily') next = addDaysIso(next, 1);
    else if (repeat === 'weekly') next = addDaysIso(next, 7);
    else {
      const d = parseIso(next);
      const day = d.getDate();
      const target = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
      target.setDate(Math.min(day, last));
      next = isoOf(target);
    }
  };
  step();
  for (let i = 0; i < 400 && next < today; i++) step();
  return next;
}

export interface TaskGroups<T extends TaskLite = TaskLite> {
  overdue: T[];
  today: T[];
  upcoming: T[];
  someday: T[];
  done: T[];
}

const byWhen = (a: TaskLite, b: TaskLite) => `${a.due ?? '9999'}${a.time ?? '99'}`.localeCompare(`${b.due ?? '9999'}${b.time ?? '99'}`) || (a.createdAt ?? 0) - (b.createdAt ?? 0);

export function groupTasks<T extends TaskLite>(tasks: T[], today: string): TaskGroups<T> {
  const g: TaskGroups<T> = { overdue: [], today: [], upcoming: [], someday: [], done: [] };
  for (const t of tasks) {
    if (t.done) g.done.push(t);
    else if (!t.due) g.someday.push(t);
    else if (t.due < today) g.overdue.push(t);
    else if (t.due === today) g.today.push(t);
    else g.upcoming.push(t);
  }
  g.overdue.sort(byWhen);
  g.today.sort(byWhen);
  g.upcoming.sort(byWhen);
  g.someday.sort(byWhen);
  g.done.sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  return g;
}

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function hhmmOf(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** When a task should ring, in ms (null for no reminder). A task "before my shift" rings 30 minutes before the shift. */
export function taskRingAt(t: Pick<TaskLite, 'due' | 'time' | 'remind' | 'beforeShift'>, shiftStart: string | null): number | null {
  if (!t.due || t.remind === 'none') return null;
  let time = t.time;
  if (t.beforeShift) time = shiftStart ? hhmmOf(minutesOf(shiftStart) - 30) : '09:00';
  if (!time) time = '09:00';
  const d = parseIso(t.due);
  const offset = t.remind === '15' ? 15 : t.remind === '60' ? 60 : 0;
  d.setHours(0, minutesOf(time) - offset, 0, 0);
  return d.getTime();
}

export function whenText(t: Pick<TaskLite, 'due' | 'time' | 'beforeShift'>, today: string): string {
  if (!t.due) return 'No date';
  const tomorrow = addDaysIso(today, 1);
  const day = t.due === today ? 'Today' : t.due === tomorrow ? 'Tomorrow' : t.due === addDaysIso(today, -1) ? 'Yesterday' : parseIso(t.due).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  if (t.beforeShift) return `${day}, before my shift`;
  return t.time ? `${day} ${t.time}` : day;
}

export function weekEnd(today: string): string {
  const d = parseIso(today);
  return addDaysIso(today, 6 - d.getDay());
}

/** Text for "in 2 h 15 min" style countdowns. */
export function untilText(ms: number): string {
  if (ms <= 0) return 'now';
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h >= 24) return `${Math.round(h / 24)} days`;
  return m ? `${h} h ${m} min` : `${h} h`;
}
