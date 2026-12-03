import { addDoc, collection, deleteDoc, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { db, storage } from '../firebase';
import { prepareImage, randomName } from '../lib/media';
import { toImages } from './posts';
import { toMusic } from './sounds';
import type { MusicRef, Story } from './types';
import { ms, str, uploadResumable } from './util';

export const STORY_TTL_MS = 24 * 60 * 60 * 1000;

export function watchStories(cb: (list: Story[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'stories'), where('expiresAt', '>', Date.now()), orderBy('expiresAt', 'asc'), limit(300)),
    (snap) => {
      const now = Date.now();
      cb(
        snap.docs
          .map((d) => {
            const x = d.data({ serverTimestamps: 'estimate' });
            const image = toImages([x.image])[0];
            if (!image) return null;
            return {
              id: d.id,
              authorId: str(x.authorId),
              image,
              caption: str(x.caption),
              music: toMusic(x.music),
              createdAt: ms(x.createdAt),
              expiresAt: Number(x.expiresAt) || 0,
              viewCount: Number(x.viewCount) || 0,
            } satisfies Story;
          })
          .filter((s): s is Story => !!s && s.expiresAt > now)
          .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)),
      );
    },
    (e) => onError?.(e),
  );
}

export async function createStory(uid: string, file: File, caption: string, music: MusicRef | null): Promise<void> {
  const img = await prepareImage(file);
  const path = `stories/${uid}/${randomName(img.ext)}`;
  const url = await uploadResumable(path, img.blob, img.contentType);
  await addDoc(collection(db, 'stories'), {
    authorId: uid,
    image: { url, path, width: img.width, height: img.height },
    caption: caption.trim().slice(0, 200),
    music,
    createdAt: serverTimestamp(),
    expiresAt: Date.now() + STORY_TTL_MS,
    viewCount: 0,
  });
}

export async function deleteStory(s: Story): Promise<void> {
  await deleteDoc(doc(db, 'stories', s.id));
  await deleteObject(ref(storage, s.image.path)).catch(() => undefined);
}

const viewed = new Set<string>();

export async function markStoryViewed(storyId: string, me: string): Promise<void> {
  if (viewed.has(storyId)) return;
  viewed.add(storyId);
  const r = doc(db, 'stories', storyId, 'views', me);
  try {
    if (!(await getDoc(r)).exists()) await setDoc(r, { at: serverTimestamp() });
  } catch {
    viewed.delete(storyId);
  }
}

export function watchStoryViews(storyId: string, cb: (list: { uid: string; at: number | null }[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'stories', storyId, 'views'), orderBy('at', 'desc'), limit(300)),
    (snap) => cb(snap.docs.map((d) => ({ uid: d.id, at: ms(d.data({ serverTimestamps: 'estimate' }).at) }))),
    () => cb([]),
  );
}
