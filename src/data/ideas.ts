import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, type QueryConstraint } from 'firebase/firestore';
import { db } from '../firebase';
import type { Comment, Idea, IdeaField, IdeaStatus } from './types';
import { ms, str } from './util';

export const IDEA_FIELDS: Record<IdeaField, { label: string; bg: string; fg: string }> = {
  events: { label: 'Events', bg: '#D7EFE8', fg: '#0A5E4D' },
  work: { label: 'Work', bg: '#CFE3F5', fg: '#1E4E79' },
  office: { label: 'Office', bg: '#E8E1F7', fg: '#4C2F99' },
  fun: { label: 'Fun', bg: '#FDE7D3', fg: '#9A3412' },
};
export const IDEA_FIELD_ORDER = Object.keys(IDEA_FIELDS) as IdeaField[];

export const IDEA_STATUS: Record<IdeaStatus, { label: string; bg: string; fg: string }> = {
  open: { label: 'Open', bg: '#EEE9E1', fg: '#3A3F4B' },
  planned: { label: 'Planned', bg: '#D7EFE8', fg: '#0A5E4D' },
  done: { label: 'Done', bg: '#1B1F2A', fg: '#F4F1EC' },
  declined: { label: 'Not now', bg: '#FDE2E2', fg: '#A11D1D' },
};

export function toIdea(id: string, x: Record<string, unknown>): Idea {
  const field = (IDEA_FIELD_ORDER as string[]).includes(x.field as string) ? (x.field as IdeaField) : 'fun';
  const status = (['open', 'planned', 'done', 'declined'] as string[]).includes(x.status as string) ? (x.status as IdeaStatus) : 'open';
  return {
    id,
    field,
    title: str(x.title),
    details: str(x.details),
    authorId: str(x.authorId),
    status,
    closesOn: typeof x.closesOn === 'string' ? x.closesOn : null,
    up: Number(x.up) || 0,
    down: Number(x.down) || 0,
    score: Number(x.score) || 0,
    commentCount: Number(x.commentCount) || 0,
    createdAt: ms(x.createdAt),
  };
}

export function watchIdeas(field: IdeaField | null, sort: 'top' | 'new', cb: (list: Idea[]) => void, onError?: (e: Error) => void): () => void {
  const cons: QueryConstraint[] = [];
  if (field) cons.push(where('field', '==', field));
  cons.push(orderBy(sort === 'top' ? 'score' : 'createdAt', 'desc'), limit(100));
  return onSnapshot(
    query(collection(db, 'ideas'), ...cons),
    (snap) => cb(snap.docs.map((d) => toIdea(d.id, d.data({ serverTimestamps: 'estimate' })))),
    (e) => onError?.(e),
  );
}

export function watchIdea(id: string, cb: (i: Idea | null) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    doc(db, 'ideas', id),
    (snap) => cb(snap.exists() ? toIdea(snap.id, snap.data({ serverTimestamps: 'estimate' })) : null),
    (e) => onError?.(e),
  );
}

export async function createIdea(uid: string, field: IdeaField, title: string, details: string, closesOn: string | null): Promise<string> {
  const r = await addDoc(collection(db, 'ideas'), {
    field,
    title: title.trim().slice(0, 120),
    details: details.trim().slice(0, 2000),
    authorId: uid,
    status: 'open',
    closesOn,
    up: 0,
    down: 0,
    score: 0,
    commentCount: 0,
    createdAt: serverTimestamp(),
  });
  return r.id;
}

export async function setIdeaStatus(id: string, status: IdeaStatus): Promise<void> {
  await updateDoc(doc(db, 'ideas', id), { status });
}

export async function deleteIdea(id: string): Promise<void> {
  await deleteDoc(doc(db, 'ideas', id));
}

export function watchMyVote(id: string, me: string, cb: (v: 1 | -1 | 0) => void): () => void {
  return onSnapshot(
    doc(db, 'ideas', id, 'votes', me),
    (snap) => {
      const v = snap.exists() ? Number(snap.data().value) : 0;
      cb(v === 1 ? 1 : v === -1 ? -1 : 0);
    },
    () => cb(0),
  );
}

export async function vote(id: string, me: string, value: 1 | -1 | 0): Promise<void> {
  const r = doc(db, 'ideas', id, 'votes', me);
  if (value === 0) await deleteDoc(r);
  else await setDoc(r, { value, at: serverTimestamp() });
}

export function watchIdeaComments(id: string, cb: (list: Comment[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'ideas', id, 'comments'), orderBy('createdAt', 'asc'), limit(300)),
    (snap) =>
      cb(
        snap.docs.map((d) => {
          const x = d.data({ serverTimestamps: 'estimate' });
          return { id: d.id, authorId: str(x.authorId), text: str(x.text), createdAt: ms(x.createdAt), parentId: null, reactions: {} };
        }),
      ),
    () => cb([]),
  );
}

export async function addIdeaComment(id: string, me: string, text: string): Promise<void> {
  await addDoc(collection(db, 'ideas', id, 'comments'), { authorId: me, text: text.trim().slice(0, 2000), createdAt: serverTimestamp() });
}

export async function deleteIdeaComment(id: string, commentId: string): Promise<void> {
  await deleteDoc(doc(db, 'ideas', id, 'comments', commentId));
}
