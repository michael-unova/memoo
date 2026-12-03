import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, where, type QueryConstraint } from 'firebase/firestore';
import { db } from '../firebase';
import { EVENT_KIND_ORDER, type EventKind } from '../lib/catalog';
import type { CalendarEvent } from './types';
import { str } from './util';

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
