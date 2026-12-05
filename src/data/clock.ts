import { doc, getDoc, collection, deleteDoc, onSnapshot, setDoc, updateDoc, serverTimestamp, deleteField } from 'firebase/firestore';
import { db } from '../firebase';
import { randomId } from '../lib/ids';
import type { ImageRef } from './types';
import { ms, str, uploadResumable } from './util';

/** The 2-minute window after the daily moment. */
export const CLOCK_WINDOW_MS = 2 * 60_000;

export interface ClockDay {
  date: string;
  at: number;
  sent: boolean;
}

export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function watchClockDay(date: string, cb: (d: ClockDay | null) => void): () => void {
  return onSnapshot(
    doc(db, 'clock', date),
    (snap) => cb(snap.exists() ? { date, at: Number(snap.get('at')) || 0, sent: snap.get('sent') === true } : null),
    () => cb(null),
  );
}

export interface Shot {
  uid: string;
  back: ImageRef;
  front: ImageRef | null;
  at: number | null;
  late: boolean;
  reactions: Record<string, string>;
}

function toShot(uid: string, x: Record<string, unknown>): Shot {
  const reactions: Record<string, string> = {};
  if (x.reactions && typeof x.reactions === 'object') for (const [k, v] of Object.entries(x.reactions as Record<string, unknown>)) if (typeof v === 'string') reactions[k] = v;
  return { uid, back: x.back as ImageRef, front: (x.front as ImageRef) ?? null, at: ms(x.at), late: x.late === true, reactions };
}

/** My own shot of the day (always readable). */
export function watchMyShot(date: string, me: string, cb: (s: Shot | null) => void): () => void {
  return onSnapshot(
    doc(db, 'clock', date, 'shots', me),
    (snap) => cb(snap.exists() ? toShot(snap.id, snap.data({ serverTimestamps: 'estimate' })) : null),
    () => cb(null),
  );
}

/** Everyone's shots: only readable once I have posted mine. */
export function watchShots(date: string, cb: (list: Shot[]) => void, onError?: () => void): () => void {
  return onSnapshot(
    collection(db, 'clock', date, 'shots'),
    (snap) => cb(snap.docs.map((d) => toShot(d.id, d.data({ serverTimestamps: 'estimate' }))).filter((s) => s.back?.url).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))),
    () => onError?.(),
  );
}

async function upload(date: string, me: string, blob: Blob, w: number, h: number): Promise<ImageRef> {
  const path = `clock/${date}/${me}/${randomId()}.jpg`;
  const url = await uploadResumable(path, blob, 'image/jpeg');
  return { url, path, width: w, height: h };
}

export interface Capture {
  blob: Blob;
  width: number;
  height: number;
}

export async function postShot(date: string, me: string, momentAt: number, back: Capture, front: Capture | null): Promise<void> {
  const b = await upload(date, me, back.blob, back.width, back.height);
  const f = front ? await upload(date, me, front.blob, front.width, front.height) : null;
  await setDoc(doc(db, 'clock', date, 'shots', me), { uid: me, back: b, front: f, at: serverTimestamp(), late: Date.now() > momentAt + CLOCK_WINDOW_MS, reactions: {} });
}

export async function reactShot(date: string, owner: string, me: string, emoji: string | null): Promise<void> {
  await updateDoc(doc(db, 'clock', date, 'shots', owner), { [`reactions.${me}`]: emoji ?? deleteField() });
}

export async function deleteShot(date: string, me: string): Promise<void> {
  await deleteDoc(doc(db, 'clock', date, 'shots', me));
}

export interface ClockStats {
  streak: number;
  best: number;
  total: number;
  onTime: number;
  last: string;
  days: Record<string, { url: string; late: boolean }>;
}

export function watchClockStats(uid: string, cb: (s: ClockStats | null) => void): () => void {
  return onSnapshot(
    doc(db, 'clockStats', uid),
    (snap) => {
      const x = snap.data();
      if (!x) return cb(null);
      const days: ClockStats['days'] = {};
      if (x.days && typeof x.days === 'object') for (const [k, v] of Object.entries(x.days as Record<string, { url?: string; late?: boolean }>)) if (v && typeof v.url === 'string') days[k] = { url: v.url, late: v.late === true };
      const last = str(x.last);
      const y = new Date();
      y.setDate(y.getDate() - 1);
      const alive = last === todayKey() || last === todayKey(y);
      cb({ streak: alive ? Number(x.streak) || 0 : 0, best: Number(x.best) || 0, total: Number(x.total) || 0, onTime: Number(x.onTime) || 0, last, days });
    },
    () => cb(null),
  );
}

/* Admin settings */

export interface ClockConfig {
  on: boolean;
  from: string;
  to: string;
}

export async function getClockConfig(): Promise<ClockConfig> {
  const snap = await getDoc(doc(db, 'config', 'app'));
  return { on: snap.get('clockOn') !== false, from: str(snap.get('clockFrom'), '11:00'), to: str(snap.get('clockTo'), '19:00') };
}

export async function saveClockConfig(c: ClockConfig): Promise<void> {
  await setDoc(doc(db, 'config', 'app'), { clockOn: c.on, clockFrom: c.from, clockTo: c.to }, { merge: true });
}
