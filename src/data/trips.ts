import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, deleteField } from 'firebase/firestore';
import { db } from '../firebase';
import { MAX_AMOUNT } from '../lib/money';
import type { ImageRef } from './types';
import { ms, str, strArr } from './util';

export const PAY_METHODS = ['MVola', 'Orange Money', 'Airtel Money', 'Cash'];
export const TRIP_CATS: { id: string; name: string; icon: string; color: string }[] = [
  { id: 'transport', name: 'Transport', icon: 'bus', color: '#2F6FD6' },
  { id: 'food', name: 'Food', icon: 'food', color: '#C2410C' },
  { id: 'stay', name: 'Stay', icon: 'bed', color: '#6D4BD1' },
  { id: 'fun', name: 'Activities', icon: 'star', color: '#CA8A04' },
  { id: 'gift', name: 'Gifts', icon: 'gift', color: '#DB2777' },
  { id: 'other', name: 'Other', icon: 'dots', color: '#8A8E99' },
];

export interface Payment {
  status: 'claimed' | 'paid';
  method: string;
  at: number | null;
}

export interface Trip {
  id: string;
  name: string;
  start: string;
  end: string;
  organiserId: string;
  members: string[];
  groupName: string;
  perPerson: number;
  methods: string[];
  payments: Record<string, Payment>;
  status: 'open' | 'closed';
  closedAt: number | null;
  createdAt: number | null;
  /** Total spent, kept up to date by the server (exact numbers come from the expenses). */
  spent: number;
}

export interface TripExpense {
  id: string;
  amount: number;
  label: string;
  category: string;
  paidBy: string;
  date: string;
  receipt: ImageRef | null;
  authorId: string;
  createdAt: number | null;
}

function toTrip(id: string, x: Record<string, unknown>): Trip {
  const payments: Record<string, Payment> = {};
  if (x.payments && typeof x.payments === 'object') {
    for (const [u, v] of Object.entries(x.payments as Record<string, Record<string, unknown>>)) {
      if (!v || typeof v !== 'object') continue;
      payments[u] = { status: v.status === 'paid' ? 'paid' : 'claimed', method: str(v.method), at: ms(v.at) };
    }
  }
  return {
    id,
    name: str(x.name, 'Trip'),
    start: str(x.start),
    end: str(x.end),
    organiserId: str(x.organiserId),
    members: strArr(x.members),
    groupName: str(x.groupName),
    perPerson: Number(x.perPerson) || 0,
    methods: strArr(x.methods),
    payments,
    status: x.status === 'closed' ? 'closed' : 'open',
    closedAt: ms(x.closedAt),
    createdAt: ms(x.createdAt),
    spent: Number(x.spent) || 0,
  };
}

function toExpense(id: string, x: Record<string, unknown>): TripExpense {
  return {
    id,
    amount: Number(x.amount) || 0,
    label: str(x.label),
    category: str(x.category, 'other'),
    paidBy: str(x.paidBy, 'pot'),
    date: str(x.date),
    receipt: x.receipt && typeof (x.receipt as ImageRef).url === 'string' ? (x.receipt as ImageRef) : null,
    authorId: str(x.authorId),
    createdAt: ms(x.createdAt),
  };
}

export function watchMyTrips(me: string, cb: (list: Trip[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'trips'), where('members', 'array-contains', me), orderBy('createdAt', 'desc'), limit(60)),
    (snap) => cb(snap.docs.map((d) => toTrip(d.id, d.data({ serverTimestamps: 'estimate' })))),
    (e) => onError?.(e),
  );
}

export function watchTrip(id: string, cb: (t: Trip | null) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    doc(db, 'trips', id),
    (snap) => cb(snap.exists() ? toTrip(snap.id, snap.data({ serverTimestamps: 'estimate' })) : null),
    (e) => onError?.(e),
  );
}

export function watchExpenses(tripId: string, cb: (list: TripExpense[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'trips', tripId, 'expenses'), orderBy('createdAt', 'desc'), limit(500)),
    (snap) => cb(snap.docs.map((d) => toExpense(d.id, d.data({ serverTimestamps: 'estimate' })))),
    (e) => onError?.(e),
  );
}

export interface TripInput {
  name: string;
  start: string;
  end: string;
  members: string[];
  groupName: string;
  perPerson: number;
  methods: string[];
}

export async function createTrip(me: string, t: TripInput): Promise<string> {
  const name = t.name.trim().slice(0, 60);
  if (!name) throw new Error('Give the trip a name');
  const perPerson = Math.round(t.perPerson);
  if (!(perPerson > 0) || perPerson > MAX_AMOUNT) throw new Error('Enter how much each person pays');
  const members = Array.from(new Set([me, ...t.members])).slice(0, 60);
  if (members.length < 2) throw new Error('Pick at least one more person');
  const ref = doc(collection(db, 'trips'));
  await setDoc(ref, {
    name,
    start: t.start,
    end: t.end || t.start,
    organiserId: me,
    members,
    groupName: t.groupName.slice(0, 60),
    perPerson,
    methods: t.methods.filter((m) => PAY_METHODS.includes(m)).slice(0, 4),
    // The organiser puts in their own share too.
    payments: { [me]: { status: 'paid', method: 'Cash', at: serverTimestamp() } },
    status: 'open',
    closedAt: null,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

/** A member says "I paid" (the organiser confirms later). */
export async function claimPaid(tripId: string, me: string, method: string): Promise<void> {
  await updateDoc(doc(db, 'trips', tripId), { [`payments.${me}`]: { status: 'claimed', method, at: serverTimestamp() } });
}

/** The organiser confirms (or records) a payment, or removes it. */
export async function setPayment(tripId: string, uid: string, method: string | null): Promise<void> {
  await updateDoc(doc(db, 'trips', tripId), { [`payments.${uid}`]: method == null ? deleteField() : { status: 'paid', method, at: serverTimestamp() } });
}

export async function updateTripMembers(tripId: string, members: string[]): Promise<void> {
  await updateDoc(doc(db, 'trips', tripId), { members: members.slice(0, 60) });
}

export async function closeTrip(tripId: string, closed: boolean): Promise<void> {
  await updateDoc(doc(db, 'trips', tripId), { status: closed ? 'closed' : 'open', closedAt: closed ? serverTimestamp() : null });
}

export async function deleteTrip(tripId: string): Promise<void> {
  await deleteDoc(doc(db, 'trips', tripId));
}

export interface ExpenseInput {
  amount: number;
  label: string;
  category: string;
  paidBy: string;
  date: string;
  receipt: ImageRef | null;
}

export async function addExpense(tripId: string, me: string, e: ExpenseInput): Promise<void> {
  const amount = Math.round(e.amount);
  if (!(amount > 0) || amount > MAX_AMOUNT) throw new Error('Enter an amount');
  await addDoc(collection(db, 'trips', tripId, 'expenses'), {
    amount,
    label: e.label.trim().slice(0, 80) || 'Expense',
    category: e.category,
    paidBy: e.paidBy,
    date: e.date,
    receipt: e.receipt,
    authorId: me,
    createdAt: serverTimestamp(),
  });
}

export async function deleteExpense(tripId: string, id: string): Promise<void> {
  await deleteDoc(doc(db, 'trips', tripId, 'expenses', id));
}

/** Push a reminder to the people who have not paid yet (sent by a Cloud Function). */
export async function nudgeUnpaid(tripId: string, me: string, to: string[]): Promise<void> {
  if (to.length === 0) return;
  await addDoc(collection(db, 'trips', tripId, 'nudges'), { by: me, to: to.slice(0, 60), createdAt: serverTimestamp() });
}
