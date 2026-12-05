import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { prepareImage } from '../lib/media';
import { randomId } from '../lib/ids';
import { isoOf } from '../lib/money';
import { DEFAULT_LISTS, hhmmOf, minutesOf, nextDue, taskRingAt, type RemindWhen, type Repeat, type TaskLite } from '../lib/space';
import type { ImageRef } from './types';
import { ms, str, strArr, uploadResumable } from './util';

/* Notes (shared notes live at the top level so everyone they are shared with can open them) */

export type ShareRole = 'edit' | 'view';

export interface CheckItem {
  id: string;
  text: string;
  done: boolean;
}

export interface Note {
  id: string;
  ownerId: string;
  title: string;
  text: string;
  checklist: CheckItem[];
  color: string;
  photos: ImageRef[];
  members: string[];
  shares: Record<string, ShareRole>;
  groups: { id: string; name: string }[];
  pinnedBy: string[];
  updatedAt: number | null;
  updatedBy: string;
}

function toNote(id: string, x: Record<string, unknown>): Note {
  const shares: Record<string, ShareRole> = {};
  if (x.shares && typeof x.shares === 'object') for (const [k, v] of Object.entries(x.shares as Record<string, unknown>)) shares[k] = v === 'edit' ? 'edit' : 'view';
  return {
    id,
    ownerId: str(x.ownerId),
    title: str(x.title),
    text: str(x.text),
    checklist: Array.isArray(x.checklist)
      ? (x.checklist as Record<string, unknown>[]).filter((c) => c && typeof c === 'object').map((c) => ({ id: str(c.id) || randomId(), text: str(c.text), done: c.done === true }))
      : [],
    color: str(x.color, '#FFFDF9'),
    photos: Array.isArray(x.photos) ? (x.photos as ImageRef[]).filter((p) => p && typeof p.url === 'string') : [],
    members: strArr(x.members),
    shares,
    groups: Array.isArray(x.groups) ? (x.groups as { id: string; name: string }[]).filter((g) => g && typeof g.name === 'string') : [],
    pinnedBy: strArr(x.pinnedBy),
    updatedAt: ms(x.updatedAt),
    updatedBy: str(x.updatedBy),
  };
}

export function watchNotes(me: string, cb: (list: Note[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'notes'), where('members', 'array-contains', me), orderBy('updatedAt', 'desc'), limit(300)),
    (snap) => cb(snap.docs.map((d) => toNote(d.id, d.data({ serverTimestamps: 'estimate' })))),
    (e) => onError?.(e),
  );
}

export function watchNote(id: string, cb: (n: Note | null) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    doc(db, 'notes', id),
    (snap) => cb(snap.exists() ? toNote(snap.id, snap.data({ serverTimestamps: 'estimate' })) : null),
    (e) => onError?.(e),
  );
}

export function newNoteId(): string {
  return doc(collection(db, 'notes')).id;
}

export interface NoteContent {
  title: string;
  text: string;
  checklist: CheckItem[];
  color: string;
  photos: ImageRef[];
}

function cleanContent(c: NoteContent) {
  return {
    title: c.title.slice(0, 120),
    text: c.text.slice(0, 20000),
    checklist: c.checklist.slice(0, 100).map((i) => ({ id: i.id, text: i.text.slice(0, 200), done: i.done })),
    color: c.color,
    photos: c.photos.slice(0, 6),
  };
}

export async function createNote(id: string, me: string, c: NoteContent): Promise<void> {
  await setDoc(doc(db, 'notes', id), {
    ownerId: me,
    ...cleanContent(c),
    members: [me],
    shares: {},
    groups: [],
    pinnedBy: [],
    updatedAt: serverTimestamp(),
    updatedBy: me,
    createdAt: serverTimestamp(),
  });
}

export async function saveNote(id: string, me: string, c: NoteContent): Promise<void> {
  await updateDoc(doc(db, 'notes', id), { ...cleanContent(c), updatedAt: serverTimestamp(), updatedBy: me });
}

export async function togglePin(n: Note, me: string): Promise<void> {
  const pinned = n.pinnedBy.includes(me);
  await updateDoc(doc(db, 'notes', n.id), { pinnedBy: pinned ? n.pinnedBy.filter((u) => u !== me) : [...n.pinnedBy, me] });
}

export async function shareNote(n: Note, shares: Record<string, ShareRole>, groups: { id: string; name: string }[]): Promise<void> {
  const clean: Record<string, ShareRole> = {};
  for (const [u, r] of Object.entries(shares)) if (u !== n.ownerId) clean[u] = r;
  await updateDoc(doc(db, 'notes', n.id), {
    shares: clean,
    groups: groups.slice(0, 5),
    members: [n.ownerId, ...Object.keys(clean)].slice(0, 100),
  });
}

/** Someone the note was shared with removes it from their notes. */
export async function leaveNote(n: Note, me: string): Promise<void> {
  const shares = { ...n.shares };
  delete shares[me];
  await updateDoc(doc(db, 'notes', n.id), { shares, members: n.members.filter((u) => u !== me), pinnedBy: n.pinnedBy.filter((u) => u !== me) });
}

export async function deleteNote(id: string): Promise<void> {
  await deleteDoc(doc(db, 'notes', id));
}

export async function uploadNotePhoto(noteId: string, me: string, file: File): Promise<ImageRef> {
  const img = await prepareImage(file, null);
  const path = `notes/${noteId}/${me}/${randomId()}.${img.ext}`;
  const url = await uploadResumable(path, img.blob, img.contentType);
  return { url, path, width: img.width, height: img.height };
}

export function canEdit(n: Note, me: string): boolean {
  return n.ownerId === me || n.shares[me] === 'edit';
}

/* Tasks (private) */

export interface Task extends TaskLite {
  noteId: string | null;
}

function toTask(id: string, x: Record<string, unknown>): Task {
  const repeat = (['daily', 'weekly', 'monthly'] as string[]).includes(str(x.repeat)) ? (x.repeat as Repeat) : 'none';
  const remind = (['at', '15', '60'] as string[]).includes(str(x.remind)) ? (x.remind as RemindWhen) : 'none';
  return {
    id,
    title: str(x.title),
    due: typeof x.due === 'string' && x.due ? x.due : null,
    time: typeof x.time === 'string' && x.time ? x.time : null,
    beforeShift: x.beforeShift === true,
    repeat,
    remind,
    list: str(x.list, 'Personal'),
    done: x.done === true,
    doneAt: ms(x.doneAt),
    createdAt: ms(x.createdAt),
    noteId: typeof x.noteId === 'string' ? x.noteId : null,
  };
}

export function watchTasks(uid: string, cb: (list: Task[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'users', uid, 'tasks'), orderBy('createdAt', 'desc'), limit(500)),
    (snap) => cb(snap.docs.map((d) => toTask(d.id, d.data({ serverTimestamps: 'estimate' })))),
    (e) => onError?.(e),
  );
}

export interface TaskInput {
  title: string;
  due: string | null;
  time: string | null;
  beforeShift: boolean;
  repeat: Repeat;
  remind: RemindWhen;
  list: string;
  noteId?: string | null;
}

function cleanTask(t: TaskInput) {
  return {
    title: t.title.trim().slice(0, 200),
    due: t.due,
    time: t.beforeShift ? null : t.time,
    beforeShift: t.beforeShift && !!t.due,
    repeat: t.due ? t.repeat : 'none',
    remind: t.due ? t.remind : 'none',
    list: t.list.slice(0, 30) || 'Personal',
  };
}

export async function addTask(uid: string, t: TaskInput, shiftStart: string | null): Promise<string> {
  const ref = doc(collection(db, 'users', uid, 'tasks'));
  await setDoc(ref, { ...cleanTask(t), noteId: t.noteId ?? null, done: false, doneAt: null, createdAt: serverTimestamp() });
  await syncTaskReminder(uid, ref.id, { ...cleanTask(t), done: false }, shiftStart);
  return ref.id;
}

export async function updateTask(uid: string, id: string, t: TaskInput, shiftStart: string | null): Promise<void> {
  await updateDoc(doc(db, 'users', uid, 'tasks', id), cleanTask(t));
  await syncTaskReminder(uid, id, { ...cleanTask(t), done: false }, shiftStart);
}

/** Ticks a task. A repeating task moves to its next date instead of staying done. */
export async function toggleTask(uid: string, t: Task, shiftStart: string | null): Promise<'done' | 'undone' | 'next'> {
  const ref = doc(db, 'users', uid, 'tasks', t.id);
  if (t.done) {
    await updateDoc(ref, { done: false, doneAt: null });
    await syncTaskReminder(uid, t.id, { ...t, done: false }, shiftStart);
    return 'undone';
  }
  const today = isoOf(new Date());
  const next = t.due ? nextDue(t.due, t.repeat, today) : null;
  if (next) {
    await updateDoc(ref, { due: next });
    const shift = t.beforeShift ? await shiftStartOn(uid, next).catch(() => null) : shiftStart;
    await syncTaskReminder(uid, t.id, { ...t, due: next, done: false }, shift);
    return 'next';
  }
  await updateDoc(ref, { done: true, doneAt: serverTimestamp() });
  await clearReminders(uid, `task_${t.id}`);
  return 'done';
}

export async function deleteTask(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'tasks', id));
  await clearReminders(uid, `task_${id}`);
}

/* Reminders: one doc per ring, picked up by the server every minute */

export type ReminderKind = 'task' | 'note' | 'manual' | 'shift' | 'evening';

export interface Reminder {
  id: string;
  uid: string;
  kind: ReminderKind;
  text: string;
  body: string;
  at: number;
  link: string;
  ref: string;
  sent: boolean;
}

function toReminder(id: string, x: Record<string, unknown>): Reminder {
  const kind = (['task', 'note', 'manual', 'shift', 'evening'] as string[]).includes(str(x.kind)) ? (x.kind as ReminderKind) : 'manual';
  return { id, uid: str(x.uid), kind, text: str(x.text), body: str(x.body), at: Number(x.at) || 0, link: str(x.link, '/space?tab=reminders'), ref: str(x.ref), sent: x.sent === true };
}

/** My reminders still to come, soonest first. */
export function watchReminders(uid: string, cb: (list: Reminder[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'reminders'), where('uid', '==', uid), where('sent', '==', false), orderBy('at', 'asc'), limit(100)),
    (snap) => cb(snap.docs.map((d) => toReminder(d.id, d.data()))),
    (e) => onError?.(e),
  );
}

export function watchReminder(id: string, cb: (r: Reminder | null) => void): () => void {
  return onSnapshot(
    doc(db, 'reminders', id),
    (snap) => cb(snap.exists() ? toReminder(snap.id, snap.data()) : null),
    () => cb(null),
  );
}

export async function addReminder(uid: string, r: { kind: ReminderKind; text: string; body?: string; at: number; link?: string; ref?: string }): Promise<void> {
  await addDoc(collection(db, 'reminders'), {
    uid,
    kind: r.kind,
    text: r.text.slice(0, 140),
    body: (r.body ?? '').slice(0, 200),
    at: Math.round(r.at),
    link: r.link ?? '/space?tab=reminders',
    ref: r.ref ?? '',
    sent: false,
    createdAt: serverTimestamp(),
  });
}

export async function moveReminder(id: string, at: number): Promise<void> {
  await updateDoc(doc(db, 'reminders', id), { at: Math.round(at), sent: false });
}

export async function deleteReminder(id: string): Promise<void> {
  await deleteDoc(doc(db, 'reminders', id));
}

/** Removes the unsent reminders tied to `ref` (a task, a note or the shift alerts). */
export async function clearReminders(uid: string, ref: string): Promise<void> {
  const snap = await getDocs(query(collection(db, 'reminders'), where('uid', '==', uid), where('ref', '==', ref), where('sent', '==', false)));
  if (snap.empty) return;
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}

async function syncTaskReminder(uid: string, taskId: string, t: Pick<TaskLite, 'title' | 'due' | 'time' | 'remind' | 'beforeShift' | 'done'>, shiftStart: string | null): Promise<void> {
  const ref = `task_${taskId}`;
  await clearReminders(uid, ref);
  if (t.done) return;
  const at = taskRingAt(t, shiftStart);
  if (at == null || at < Date.now() - 60_000) return;
  const body = t.beforeShift ? 'Before your shift' : t.time ? `Due at ${t.time}` : 'Due today';
  await addReminder(uid, { kind: 'task', text: t.title, body, at, link: '/space?tab=todo', ref });
}

/* Settings: lists and automatic shift reminders */

export interface SpaceSettings {
  lists: string[];
  shiftBefore: boolean;
  shiftBeforeMin: number;
  evening: boolean;
  eveningAt: string;
}

export const DEFAULT_SPACE: SpaceSettings = { lists: DEFAULT_LISTS, shiftBefore: true, shiftBeforeMin: 30, evening: false, eveningAt: '20:00' };

export function watchSpaceSettings(uid: string, cb: (s: SpaceSettings) => void): () => void {
  return onSnapshot(
    doc(db, 'users', uid, 'space', 'settings'),
    (snap) => {
      const x = snap.data() ?? {};
      const lists = strArr(x.lists).filter((l) => l.trim()).slice(0, 12);
      cb({
        lists: lists.length ? lists : DEFAULT_LISTS,
        shiftBefore: x.shiftBefore !== false,
        shiftBeforeMin: [15, 30, 60].includes(Number(x.shiftBeforeMin)) ? Number(x.shiftBeforeMin) : 30,
        evening: x.evening === true,
        eveningAt: typeof x.eveningAt === 'string' && /^\d\d:\d\d$/.test(x.eveningAt) ? x.eveningAt : '20:00',
      });
    },
    () => cb(DEFAULT_SPACE),
  );
}

export async function saveSpaceSettings(uid: string, s: Partial<SpaceSettings>): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'space', 'settings'), s, { merge: true });
}

interface ShiftDay {
  date: string;
  kind: string;
  start: string;
  end: string;
  title: string;
}

/**
 * Rebuilds the automatic shift reminders for the next 8 days from my schedule:
 * "30 min before my shift" and an evening preview of tomorrow's shift.
 */
export async function syncShiftReminders(uid: string, settings: SpaceSettings, days: ShiftDay[]): Promise<void> {
  const ref = 'shift';
  const existing = await getDocs(query(collection(db, 'reminders'), where('uid', '==', uid), where('ref', '==', ref), where('sent', '==', false)));
  const wanted: { kind: ReminderKind; text: string; body: string; at: number }[] = [];
  const now = Date.now();
  const byDate = new Map(days.map((d) => [d.date, d]));
  const start = new Date();
  for (let i = 0; i < 8; i++) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = isoOf(day);
    const s = byDate.get(iso);
    if (settings.shiftBefore && s && s.kind === 'shift' && s.start) {
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutesOf(s.start) - settings.shiftBeforeMin).getTime();
      if (at > now) wanted.push({ kind: 'shift', text: `Your shift starts in ${settings.shiftBeforeMin} min`, body: `${s.title || 'Shift'} ${s.start} to ${s.end}. Have a great shift!`, at });
    }
    if (settings.evening) {
      const tomorrow = isoOf(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1));
      const t = byDate.get(tomorrow);
      if (t) {
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutesOf(settings.eveningAt)).getTime();
        const body = t.kind === 'shift' && t.start ? `${t.title || 'Shift'} ${t.start} to ${t.end}` : t.kind === 'off' ? 'Day off. Enjoy!' : 'On leave';
        if (at > now) wanted.push({ kind: 'evening', text: "Tomorrow's shift", body, at });
      }
    }
  }
  const key = (r: { kind: string; at: number; body: string }) => `${r.kind}|${r.at}|${r.body}`;
  const have = new Map(existing.docs.map((d) => [key({ kind: str(d.get('kind')), at: Number(d.get('at')), body: str(d.get('body')) }), d]));
  const keep = new Set(wanted.map(key));
  const batch = writeBatch(db);
  let writes = 0;
  for (const [k, d] of have) if (!keep.has(k)) (batch.delete(d.ref), writes++);
  for (const w of wanted) {
    if (have.has(key(w))) continue;
    batch.set(doc(collection(db, 'reminders')), { uid, kind: w.kind, text: w.text, body: w.body, at: w.at, link: '/', ref, sent: false, createdAt: serverTimestamp() });
    writes++;
  }
  if (writes) await batch.commit();
}

export { hhmmOf };

/** Start time of my shift on a day ("13:00"), or null when I do not work that day. */
export async function shiftStartOn(uid: string, date: string | null): Promise<string | null> {
  if (!date) return null;
  const snap = await getDocs(query(collection(db, 'users', uid, 'events'), where('date', '==', date)));
  const shift = snap.docs.map((d) => d.data()).find((x) => x.kind === 'shift' && typeof x.start === 'string' && x.start);
  return shift ? String(shift.start) : null;
}
