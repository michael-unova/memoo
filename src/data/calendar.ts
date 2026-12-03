import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, where, writeBatch, type QueryConstraint } from 'firebase/firestore';
import { db } from '../firebase';
import { EVENT_KIND_ORDER, type EventKind } from '../lib/catalog';
import type { CalendarEvent } from './types';
import { str } from './util';
import { DEFAULT_CONFIG, MAX_PRESETS, scheduleOps, type NewScheduleEvent, type Preset, type ScheduleConfig } from '../lib/schedule';

export function watchEvents(
  uid: string,
  isMe: boolean,
  from: string,
  to: string,
  cb: (list: CalendarEvent[]) => void,
  onError?: (e: Error) => void,
): () => void {
  const cons: QueryConstraint[] = [];
  if (!isMe) cons.push(where('visibility', '==', 'everyone'));
  cons.push(where('date', '>=', from), where('date', '<=', to), orderBy('date', 'asc'));
  return onSnapshot(
    query(collection(db, 'users', uid, 'events'), ...cons),
    (snap) =>
      cb(
        snap.docs
          .map((d) => {
            const x = d.data();
            const kind = (EVENT_KIND_ORDER as string[]).includes(x.kind) ? (x.kind as EventKind) : 'personal';
            return {
              id: d.id,
              title: str(x.title),
              date: str(x.date),
              start: str(x.start),
              end: str(x.end),
              kind,
              visibility: x.visibility === 'me' ? 'me' : 'everyone',
            } satisfies CalendarEvent;
          })
          .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)),
      ),
    (e) => onError?.(e),
  );
}

export async function addEvent(uid: string, e: Omit<CalendarEvent, 'id'>): Promise<void> {
  await addDoc(collection(db, 'users', uid, 'events'), {
    title: e.title.trim().slice(0, 80),
    date: e.date,
    start: e.start,
    end: e.end,
    kind: e.kind,
    visibility: e.visibility,
    createdAt: serverTimestamp(),
  });
}

export async function deleteEvent(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'events', id));
}

const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

function toPreset(v: unknown): Preset | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>;
  const kind = x.kind === 'shift' || x.kind === 'off' || x.kind === 'leave' ? x.kind : null;
  if (!kind || typeof x.id !== 'string' || typeof x.label !== 'string') return null;
  const start = typeof x.start === 'string' && TIME.test(x.start) ? x.start : '';
  const end = typeof x.end === 'string' && TIME.test(x.end) ? x.end : '';
  if (kind === 'shift' && (!start || !end)) return null;
  return { id: x.id, label: x.label.slice(0, 30), kind, start, end };
}

/** My presets and usual week. Falls back to the defaults until the person saves their own. */
export function watchScheduleConfig(uid: string, cb: (c: ScheduleConfig) => void): () => void {
  return onSnapshot(
    doc(db, 'users', uid, 'calendarConfig', 'main'),
    (snap) => {
      const x = snap.data();
      if (!x) return cb(DEFAULT_CONFIG);
      const presets = (Array.isArray(x.presets) ? x.presets : []).map(toPreset).filter((p): p is Preset => !!p).slice(0, MAX_PRESETS);
      const ids = new Set(presets.map((p) => p.id));
      const week = Array.from({ length: 7 }, (_, i) => {
        const v = Array.isArray(x.week) ? x.week[i] : null;
        return typeof v === 'string' && ids.has(v) ? v : null;
      });
      cb(presets.length ? { presets, week } : DEFAULT_CONFIG);
    },
    () => cb(DEFAULT_CONFIG),
  );
}

export async function saveScheduleConfig(uid: string, c: ScheduleConfig): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'calendarConfig', 'main'), {
    presets: c.presets.slice(0, MAX_PRESETS).map((p) => ({ id: p.id, label: p.label.trim().slice(0, 30) || 'Shift', kind: p.kind, start: p.kind === 'shift' ? p.start : '', end: p.kind === 'shift' ? p.end : '' })),
    week: c.week.slice(0, 7),
    updatedAt: serverTimestamp(),
  });
}

/** Deletes and creates schedule entries in batches. */
export async function applyScheduleOps(uid: string, ops: { remove: string[]; add: NewScheduleEvent[] }, visibility: 'everyone' | 'me' = 'everyone'): Promise<void> {
  const writes = [...ops.remove.map((id) => ({ type: 'del' as const, id })), ...ops.add.map((e) => ({ type: 'add' as const, e }))];
  for (let i = 0; i < writes.length; i += 450) {
    const batch = writeBatch(db);
    for (const w of writes.slice(i, i + 450)) {
      if (w.type === 'del') batch.delete(doc(db, 'users', uid, 'events', w.id));
      else batch.set(doc(collection(db, 'users', uid, 'events')), { ...w.e, title: w.e.title.slice(0, 80) || 'Shift', visibility, createdAt: serverTimestamp() });
    }
    await batch.commit();
  }
}

/** Gives each day exactly one schedule (or none). Personal and team events stay. */
export async function setSchedule(uid: string, days: string[], preset: Preset | null, existing: CalendarEvent[]): Promise<void> {
  await applyScheduleOps(uid, scheduleOps(days, preset, existing));
}
