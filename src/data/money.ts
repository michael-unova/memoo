import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { db, storage } from '../firebase';
import { randomId } from '../lib/ids';
import { prepareImage } from '../lib/media';
import { DEFAULT_CATS, MAX_AMOUNT, nextOccurrence, type Freq, type MoneyCat, type MoneyType, type RecurringRule } from '../lib/money';
import type { ImageRef } from './types';
import { ms, str, uploadResumable } from './util';

/* Everything here lives under users/{uid}: only the owner can read it. No admin, Sup or Manager ever sees it. */

export interface MoneySettings {
  cats: MoneyCat[];
  goals: Record<string, number>;
}

function toCat(x: Record<string, unknown>): MoneyCat | null {
  if (!x || typeof x.id !== 'string' || typeof x.name !== 'string') return null;
  return {
    id: x.id,
    name: x.name.slice(0, 30),
    type: x.type === 'in' ? 'in' : 'out',
    color: str(x.color, '#8A8E99'),
    icon: str(x.icon, 'dots'),
    limit: Math.max(0, Number(x.limit) || 0),
  };
}

export function watchMoneySettings(uid: string, cb: (s: MoneySettings) => void): () => void {
  return onSnapshot(
    doc(db, 'users', uid, 'money', 'settings'),
    (snap) => {
      const x = snap.data() ?? {};
      const cats = Array.isArray(x.cats) ? (x.cats as Record<string, unknown>[]).map(toCat).filter((c): c is MoneyCat => !!c) : [];
      const goals: Record<string, number> = {};
      if (x.goals && typeof x.goals === 'object') for (const [k, v] of Object.entries(x.goals as Record<string, unknown>)) if (Number(v) > 0) goals[k] = Number(v);
      cb({ cats: cats.length ? cats : DEFAULT_CATS, goals });
    },
    () => cb({ cats: DEFAULT_CATS, goals: {} }),
  );
}

export async function saveCats(uid: string, cats: MoneyCat[]): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'money', 'settings'), { cats: cats.slice(0, 40) }, { merge: true });
}

export async function saveGoal(uid: string, year: number, amount: number): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'money', 'settings'), { goals: { [String(year)]: Math.max(0, Math.min(MAX_AMOUNT, Math.round(amount))) } }, { merge: true });
}

/* Transactions */

export interface Txn {
  id: string;
  type: MoneyType;
  amount: number;
  cat: string;
  name: string;
  note: string;
  date: string;
  month: string;
  receipt: ImageRef | null;
  recurringId: string | null;
  createdAt: number | null;
}

function toTxn(id: string, x: Record<string, unknown>): Txn {
  return {
    id,
    type: x.type === 'in' ? 'in' : 'out',
    amount: Number(x.amount) || 0,
    cat: str(x.cat, 'other'),
    name: str(x.name),
    note: str(x.note),
    date: str(x.date),
    month: str(x.month),
    receipt: x.receipt && typeof (x.receipt as ImageRef).url === 'string' ? (x.receipt as ImageRef) : null,
    recurringId: typeof x.recurringId === 'string' ? x.recurringId : null,
    createdAt: ms(x.createdAt),
  };
}

/** Transactions between two months included ("2026-01" to "2026-12"). */
export function watchTxns(uid: string, fromMonth: string, toMonth: string, cb: (list: Txn[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'users', uid, 'txns'), where('month', '>=', fromMonth), where('month', '<=', toMonth), orderBy('month', 'desc'), limit(2000)),
    (snap) =>
      cb(
        snap.docs
          .map((d) => toTxn(d.id, d.data({ serverTimestamps: 'estimate' })))
          .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? 0) - (a.createdAt ?? 0)),
      ),
    (e) => onError?.(e),
  );
}

export interface TxnInput {
  type: MoneyType;
  amount: number;
  cat: string;
  name: string;
  note: string;
  date: string;
  receipt: ImageRef | null;
}

function cleanTxn(t: TxnInput) {
  const amount = Math.round(t.amount);
  if (!(amount > 0) || amount > MAX_AMOUNT) throw new Error('Enter an amount');
  return { type: t.type, amount, cat: t.cat.slice(0, 40), name: t.name.trim().slice(0, 80), note: t.note.trim().slice(0, 300), date: t.date, month: t.date.slice(0, 7), receipt: t.receipt };
}

export async function addTxn(uid: string, t: TxnInput): Promise<void> {
  await addDoc(collection(db, 'users', uid, 'txns'), { ...cleanTxn(t), recurringId: null, createdAt: serverTimestamp() });
}

export async function updateTxn(uid: string, id: string, t: TxnInput): Promise<void> {
  await updateDoc(doc(db, 'users', uid, 'txns', id), cleanTxn(t));
}

export async function deleteTxn(uid: string, t: Txn): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'txns', t.id));
  if (t.receipt?.path) await deleteObject(ref(storage, t.receipt.path)).catch(() => undefined);
}

export async function uploadReceipt(folder: string, me: string, file: File): Promise<ImageRef> {
  const img = await prepareImage(file, null);
  const path = `${folder}/${me}/${randomId()}.${img.ext}`;
  const url = await uploadResumable(path, img.blob, img.contentType);
  return { url, path, width: img.width, height: img.height };
}

/* Recurring */

export interface Recurring extends RecurringRule {
  id: string;
  name: string;
  amount: number;
  type: MoneyType;
  cat: string;
  active: boolean;
  next: string | null;
  lastAdded: string | null;
}

function toRecurring(id: string, x: Record<string, unknown>): Recurring {
  const freq = (['daily', 'weekly', 'monthly', 'yearly'] as string[]).includes(str(x.freq)) ? (x.freq as Freq) : 'monthly';
  return {
    id,
    name: str(x.name),
    amount: Number(x.amount) || 0,
    type: x.type === 'in' ? 'in' : 'out',
    cat: str(x.cat, 'other'),
    freq,
    day: Number(x.day) || 1,
    weekday: Number(x.weekday) || 0,
    month: Number(x.month) || 1,
    start: str(x.start),
    end: typeof x.end === 'string' && x.end ? x.end : null,
    active: x.active !== false,
    next: typeof x.next === 'string' && x.next ? x.next : null,
    lastAdded: typeof x.lastAdded === 'string' && x.lastAdded ? x.lastAdded : null,
  };
}

export function watchRecurring(uid: string, cb: (list: Recurring[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'users', uid, 'recurring'), orderBy('createdAt', 'asc'), limit(100)),
    (snap) => cb(snap.docs.map((d) => toRecurring(d.id, d.data()))),
    (e) => onError?.(e),
  );
}

export interface RecurringInput extends RecurringRule {
  name: string;
  amount: number;
  type: MoneyType;
  cat: string;
}

function cleanRecurring(r: RecurringInput, from: string) {
  const amount = Math.round(r.amount);
  if (!(amount > 0) || amount > MAX_AMOUNT) throw new Error('Enter an amount');
  if (!r.name.trim()) throw new Error('Give it a name');
  const rule: RecurringRule = { freq: r.freq, day: Math.min(31, Math.max(1, r.day)), weekday: Math.min(6, Math.max(0, r.weekday)), month: Math.min(12, Math.max(1, r.month)), start: r.start, end: r.end };
  return { ...rule, name: r.name.trim().slice(0, 60), amount, type: r.type, cat: r.cat, next: nextOccurrence(rule, from) };
}

export async function addRecurring(uid: string, r: RecurringInput, today: string): Promise<void> {
  const data = cleanRecurring(r, today);
  await addDoc(collection(db, 'users', uid, 'recurring'), { ...data, active: data.next != null, lastAdded: null, createdAt: serverTimestamp() });
}

export async function updateRecurring(uid: string, id: string, r: RecurringInput, today: string, lastAdded: string | null): Promise<void> {
  // Never add the same day twice: start looking after the last day it was added.
  const from = lastAdded && lastAdded >= today ? nextDayOf(lastAdded) : today;
  const data = cleanRecurring(r, from);
  await updateDoc(doc(db, 'users', uid, 'recurring', id), { ...data, active: data.next != null });
}

function nextDayOf(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const x = new Date(y, m - 1, d + 1);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export async function setRecurringActive(uid: string, r: Recurring, active: boolean, today: string): Promise<void> {
  const from = r.lastAdded && r.lastAdded >= today ? nextDayOf(r.lastAdded) : today;
  const next = active ? nextOccurrence(r, from) : r.next;
  await updateDoc(doc(db, 'users', uid, 'recurring', r.id), { active: active && next != null, next });
}

export async function deleteRecurring(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'recurring', id));
}
