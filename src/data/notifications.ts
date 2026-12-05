import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { ms, str } from './util';

export type NoteType = 'post' | 'urgent' | 'mention' | 'reaction' | 'comment' | 'game' | 'album' | 'idea' | 'reminder' | 'note' | 'trip' | 'money' | 'champion' | 'secret' | 'clock';

export interface Note {
  id: string;
  type: NoteType;
  actorId: string;
  text: string;
  link: string;
  image: string | null;
  read: boolean;
  createdAt: number | null;
}

const TYPES: NoteType[] = ['post', 'urgent', 'mention', 'reaction', 'comment', 'game', 'album', 'idea', 'reminder', 'note', 'trip', 'money', 'champion', 'secret', 'clock'];

export function watchNotifications(uid: string, cb: (list: Note[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'users', uid, 'notifications'), orderBy('createdAt', 'desc'), limit(80)),
    (snap) =>
      cb(
        snap.docs.map((d) => {
          const x = d.data({ serverTimestamps: 'estimate' });
          return {
            id: d.id,
            type: (TYPES as string[]).includes(x.type) ? (x.type as NoteType) : 'post',
            actorId: str(x.actorId),
            text: str(x.text),
            link: str(x.link, '/'),
            image: typeof x.image === 'string' && x.image ? x.image : null,
            read: x.read === true,
            createdAt: ms(x.createdAt),
          };
        }),
      ),
    (e) => onError?.(e),
  );
}

export async function markNoteRead(uid: string, id: string): Promise<void> {
  await updateDoc(doc(db, 'users', uid, 'notifications', id), { read: true });
}

export async function markAllNotesRead(uid: string, notes: Note[]): Promise<void> {
  const unread = notes.filter((n) => !n.read);
  for (let i = 0; i < unread.length; i += 400) {
    const batch = writeBatch(db);
    unread.slice(i, i + 400).forEach((n) => batch.update(doc(db, 'users', uid, 'notifications', n.id), { read: true }));
    await batch.commit();
  }
}
