import { addDoc, collection, deleteDoc, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { db, storage } from '../firebase';
import { prepareImage, randomName } from '../lib/media';
import { toImages } from './posts';
import { toMusic } from './sounds';
import type { MusicRef, Story, StoryVideo } from './types';
import { extOf, MAX_STORY_SECONDS, type Frame } from '../lib/video';
import { ms, str, uploadResumable } from './util';

export const STORY_TTL_MS = 24 * 60 * 60 * 1000;

function toVideo(v: unknown): StoryVideo | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>;
  if (typeof x.url !== 'string' || !x.url) return null;
  const start = Number(x.start) || 0;
  const end = Number(x.end) || 0;
  return { url: x.url, path: str(x.path), start, end: end > start ? end : start + MAX_STORY_SECONDS, width: Number(x.width) || 0, height: Number(x.height) || 0, size: Number(x.size) || 0 };
}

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
              video: toVideo(x.video),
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
    video: null,
    music,
    createdAt: serverTimestamp(),
    expiresAt: Date.now() + STORY_TTL_MS,
    viewCount: 0,
  });
}

export interface VideoUpload {
  blob: Blob;
  mime: string;
  width: number;
  height: number;
  start: number;
  end: number;
}

/** Uploads the (already lighter) video and its cover picture, then shares the story for 24 hours. */
export async function createVideoStory(uid: string, video: VideoUpload, poster: Frame, caption: string, onProgress: (p: number) => void): Promise<void> {
  const name = randomName('x').replace(/\.x$/, '');
  const vPath = `stories/${uid}/${name}.${extOf(video.mime)}`;
  const iPath = `stories/${uid}/${name}.jpg`;
  const total = video.blob.size + poster.blob.size;
  const imageUrl = await uploadResumable(iPath, poster.blob, 'image/jpeg', (p) => onProgress((p * poster.blob.size) / total));
  let videoUrl: string;
  try {
    videoUrl = await uploadResumable(vPath, video.blob, video.mime, (p) => onProgress((poster.blob.size + p * video.blob.size) / total));
  } catch (e) {
    await deleteObject(ref(storage, iPath)).catch(() => undefined);
    throw e;
  }
  await addDoc(collection(db, 'stories'), {
    authorId: uid,
    image: { url: imageUrl, path: iPath, width: poster.width, height: poster.height },
    video: { url: videoUrl, path: vPath, start: Math.max(0, video.start), end: video.end, width: video.width, height: video.height, size: video.blob.size },
    caption: caption.trim().slice(0, 200),
    music: null,
    createdAt: serverTimestamp(),
    expiresAt: Date.now() + STORY_TTL_MS,
    viewCount: 0,
  });
}

export async function deleteStory(s: Story): Promise<void> {
  await deleteDoc(doc(db, 'stories', s.id));
  await deleteObject(ref(storage, s.image.path)).catch(() => undefined);
  if (s.video?.path) await deleteObject(ref(storage, s.video.path)).catch(() => undefined);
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
