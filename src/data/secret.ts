import { addDoc, collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, arrayRemove, arrayUnion } from 'firebase/firestore';
import { db } from '../firebase';
import type { SecretMode, SecretTheme } from '../lib/secret';
import { ms, str, strArr } from './util';

export type SecretStatus = 'open' | 'drawing' | 'drawn' | 'revealing' | 'revealed' | 'cancelled';

export interface Secret {
  id: string;
  theme: SecretTheme;
  title: string;
  organiserId: string;
  invited: string[];
  groupName: string;
  members: string[];
  mode: SecretMode;
  budget: number;
  joinUntil: string;
  giftDay: string;
  status: SecretStatus;
  reveal: { from: string; to: string }[];
  error: string;
  createdAt: number | null;
}

function toSecret(id: string, x: Record<string, unknown>): Secret {
  const st = str(x.status);
  return {
    id,
    theme: (str(x.theme, 'custom') as SecretTheme) || 'custom',
    title: str(x.title, 'Secret friend'),
    organiserId: str(x.organiserId),
    invited: strArr(x.invited),
    groupName: str(x.groupName),
    members: strArr(x.members),
    mode: x.mode === 'kind' ? 'kind' : 'gift',
    budget: Number(x.budget) || 0,
    joinUntil: str(x.joinUntil),
    giftDay: str(x.giftDay),
    status: (['open', 'drawing', 'drawn', 'revealing', 'revealed', 'cancelled'].includes(st) ? st : 'open') as SecretStatus,
    reveal: Array.isArray(x.reveal) ? (x.reveal as { from: string; to: string }[]).filter((p) => p && typeof p.from === 'string') : [],
    error: str(x.error),
    createdAt: ms(x.createdAt),
  };
}

/** Recent secret friend games, newest first (the team is small). */
export function watchSecrets(cb: (list: Secret[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'secrets'), orderBy('createdAt', 'desc'), limit(20)),
    (snap) => cb(snap.docs.map((d) => toSecret(d.id, d.data({ serverTimestamps: 'estimate' })))),
    () => cb([]),
  );
}

export function watchSecret(id: string, cb: (s: Secret | null) => void): () => void {
  return onSnapshot(
    doc(db, 'secrets', id),
    (snap) => cb(snap.exists() ? toSecret(snap.id, snap.data({ serverTimestamps: 'estimate' })) : null),
    () => cb(null),
  );
}

export function canJoin(s: Secret, me: string): boolean {
  return s.status === 'open' && (s.invited.length === 0 || s.invited.includes(me) || s.organiserId === me);
}

export interface SecretInput {
  theme: SecretTheme;
  title: string;
  invited: string[];
  groupName: string;
  mode: SecretMode;
  budget: number;
  joinUntil: string;
  giftDay: string;
}

export async function createSecret(me: string, s: SecretInput): Promise<string> {
  const title = s.title.trim().slice(0, 60);
  if (!title) throw new Error('Give it a name');
  if (s.giftDay < s.joinUntil) throw new Error('The gift day must be after the last day to join');
  const ref = doc(collection(db, 'secrets'));
  await setDoc(ref, {
    theme: s.theme,
    title,
    organiserId: me,
    invited: s.invited.slice(0, 100),
    groupName: s.groupName.slice(0, 60),
    members: [me],
    mode: s.mode,
    budget: s.mode === 'gift' ? Math.max(0, Math.round(s.budget)) : 0,
    joinUntil: s.joinUntil,
    giftDay: s.giftDay,
    status: 'open',
    reveal: [],
    error: '',
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function joinSecret(id: string, me: string, join: boolean): Promise<void> {
  await updateDoc(doc(db, 'secrets', id), { members: join ? arrayUnion(me) : arrayRemove(me) });
}

/** Organiser: draw now (the server does the draw so nobody can see it), reveal now, or cancel. */
export async function setSecretStatus(id: string, status: 'drawing' | 'revealing' | 'cancelled'): Promise<void> {
  await updateDoc(doc(db, 'secrets', id), { status, error: '' });
}

/* Wish lists */

export interface Wish {
  likes: string[];
  avoid: string;
}

export function watchWishes(id: string, cb: (w: Record<string, Wish>) => void): () => void {
  return onSnapshot(
    collection(db, 'secrets', id, 'wishes'),
    (snap) => {
      const out: Record<string, Wish> = {};
      snap.docs.forEach((d) => (out[d.id] = { likes: strArr(d.get('likes')).slice(0, 10), avoid: str(d.get('avoid')) }));
      cb(out);
    },
    () => cb({}),
  );
}

export async function saveWish(id: string, me: string, w: Wish): Promise<void> {
  await setDoc(doc(db, 'secrets', id, 'wishes', me), { likes: w.likes.map((l) => l.slice(0, 40)).slice(0, 10), avoid: w.avoid.slice(0, 200), updatedAt: serverTimestamp() });
}

/* Who I give to (only I can read it) */

export function watchMyPair(id: string, me: string, cb: (to: string | null) => void): () => void {
  return onSnapshot(
    doc(db, 'secrets', id, 'pairs', me),
    (snap) => cb(snap.exists() ? str(snap.get('to')) || null : null),
    () => cb(null),
  );
}

/* Anonymous chats: one thread per receiver, between them and their secret giver */

export interface SecretMsg {
  id: string;
  from: 'santa' | 'friend';
  text: string;
  createdAt: number | null;
}

export function watchThread(id: string, receiver: string, cb: (list: SecretMsg[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'secrets', id, 'threads', receiver, 'messages'), orderBy('createdAt', 'asc'), limit(300)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, from: d.get('from') === 'santa' ? 'santa' : 'friend', text: str(d.get('text')), createdAt: ms(d.data({ serverTimestamps: 'estimate' }).createdAt) }))),
    () => cb([]),
  );
}

export async function sendSecretMsg(id: string, receiver: string, from: 'santa' | 'friend', text: string): Promise<void> {
  const t = text.trim().slice(0, 500);
  if (!t) return;
  await addDoc(collection(db, 'secrets', id, 'threads', receiver, 'messages'), { from, text: t, createdAt: serverTimestamp() });
}

/* Guesses on gift day */

export function watchGuesses(id: string, cb: (g: Record<string, string>) => void): () => void {
  return onSnapshot(
    collection(db, 'secrets', id, 'guesses'),
    (snap) => {
      const out: Record<string, string> = {};
      snap.docs.forEach((d) => (out[d.id] = str(d.get('guess'))));
      cb(out);
    },
    () => cb({}),
  );
}

export async function saveGuess(id: string, me: string, guess: string): Promise<void> {
  await setDoc(doc(db, 'secrets', id, 'guesses', me), { guess, at: serverTimestamp() });
}
