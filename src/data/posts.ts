import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
  type QueryConstraint,
} from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { db, storage } from '../firebase';
import { isPostType, isReaction, reactionKey, toReactionMap, type PostType, type ReactionKind } from '../lib/catalog';
import { prepareImage, randomName, type Crop } from '../lib/media';
import type { VoiceResult } from '../lib/voice';
import type { Comment, ImageRef, MusicRef, Post, SeenEntry, VoiceRef } from './types';
import { toMusic } from './sounds';
import { parseMusicLink } from '../lib/links';
import { ms, str, strArr, uploadResumable } from './util';

export function toImages(v: unknown): ImageRef[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({ url: str(x.url), path: str(x.path), width: Number(x.width) || 1, height: Number(x.height) || 1 }))
    .filter((x) => x.url);
}

export function toVoice(v: unknown): VoiceRef | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>;
  if (typeof x.url !== 'string') return null;
  return {
    url: x.url,
    path: str(x.path),
    seconds: Number(x.seconds) || 0,
    contentType: str(x.contentType, 'audio/mp4'),
    peaks: Array.isArray(x.peaks) ? x.peaks.map((p) => Number(p) || 0.1) : [],
  };
}

export function toPost(id: string, d: DocumentData): Post {
  const counts: Post['reactionCounts'] = {};
  const rc = (d.reactionCounts ?? {}) as Record<string, unknown>;
  for (const [k, n] of Object.entries(rc)) if (isReaction(k) && typeof n === 'number' && n > 0) counts[k] = n;
  return {
    id,
    authorId: str(d.authorId),
    type: isPostType(d.type) ? d.type : 'info',
    text: str(d.text),
    images: toImages(d.images),
    voice: toVoice(d.voice),
    music: toMusic(d.music),
    musicLink: typeof d.musicLink === 'string' && parseMusicLink(d.musicLink) ? d.musicLink : null,
    eventDate: typeof d.eventDate === 'string' ? d.eventDate : null,
    createdAt: ms(d.createdAt),
    seenCount: Number(d.seenCount) || 0,
    seenPreview: strArr(d.seenPreview),
    reactionCounts: counts,
    commentCount: Number(d.commentCount) || 0,
  };
}

export function watchFeed(type: PostType | null, max: number, cb: (posts: Post[]) => void, onError?: (e: Error) => void): () => void {
  const cons: QueryConstraint[] = [];
  if (type) cons.push(where('type', '==', type));
  cons.push(orderBy('createdAt', 'desc'), limit(max));
  return onSnapshot(
    query(collection(db, 'posts'), ...cons),
    (snap) => cb(snap.docs.map((d) => toPost(d.id, d.data({ serverTimestamps: 'estimate' })))),
    (e) => onError?.(e),
  );
}

export function watchPost(id: string, cb: (p: Post | null) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    doc(db, 'posts', id),
    (snap) => cb(snap.exists() ? toPost(snap.id, snap.data({ serverTimestamps: 'estimate' })) : null),
    (e) => onError?.(e),
  );
}

export interface PhotoInput {
  file: File;
  crop: Crop | null;
}

export interface NewPost {
  type: PostType;
  text: string;
  photos: PhotoInput[];
  voice: VoiceResult | null;
  music: MusicRef | null;
  musicLink: string | null;
  eventDate: string | null;
}

export const MAX_POST_IMAGES = 10;

/** Creates a post. onProgress gets a label and the overall progress from 0 to 1. */
export async function createPost(uid: string, p: NewPost, onProgress?: (label: string, value: number) => void): Promise<string> {
  const images: ImageRef[] = [];
  const photos = p.photos.slice(0, MAX_POST_IMAGES);
  const steps = photos.length + (p.voice ? 1 : 0) + 1;
  for (let i = 0; i < photos.length; i++) {
    const label = photos.length > 1 ? `Uploading photo ${i + 1} of ${photos.length}` : 'Uploading photo';
    onProgress?.(label, i / steps);
    const img = await prepareImage(photos[i].file, photos[i].crop);
    const path = `posts/${uid}/${randomName(img.ext)}`;
    const url = await uploadResumable(path, img.blob, img.contentType, (f) => onProgress?.(label, (i + f) / steps));
    images.push({ url, path, width: img.width, height: img.height });
  }
  let voice: VoiceRef | null = null;
  if (p.voice) {
    onProgress?.('Uploading voice note', photos.length / steps);
    const path = `posts/${uid}/${randomName(p.voice.ext)}`;
    const url = await uploadResumable(path, p.voice.blob, p.voice.contentType);
    voice = { url, path, seconds: Math.round(p.voice.seconds * 10) / 10, contentType: p.voice.contentType, peaks: p.voice.peaks };
  }
  onProgress?.('Posting', (steps - 1) / steps);
  const created = await addDoc(collection(db, 'posts'), {
    authorId: uid,
    type: p.type,
    text: p.text.trim(),
    images,
    voice,
    music: p.music,
    musicLink: p.musicLink ? parseMusicLink(p.musicLink)?.url ?? null : null,
    eventDate: p.eventDate,
    createdAt: serverTimestamp(),
    seenCount: 0,
    seenPreview: [],
    reactionCounts: {},
    commentCount: 0,
  });
  return created.id;
}

export async function deletePost(post: Post): Promise<void> {
  await deleteDoc(doc(db, 'posts', post.id));
  const paths = [...post.images.map((i) => i.path), post.voice?.path].filter((x): x is string => !!x);
  await Promise.all(paths.map((p) => deleteObject(ref(storage, p)).catch(() => undefined)));
}

/* Seen by */

const SEEN_KEY = 'memoo.seen.v1';
const seenLocal: Set<string> = (() => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]);
  } catch {
    return new Set<string>();
  }
})();
const seenInFlight = new Set<string>();

function persistSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seenLocal].slice(-800)));
  } catch {
    // storage full or blocked: seen tracking still works, it just re-checks the server
  }
}

export function alreadySeen(postId: string): boolean {
  return seenLocal.has(postId);
}

/** Records that I saw a post. Safe to call many times; writes once. */
export async function markSeen(postId: string, me: string): Promise<void> {
  if (seenLocal.has(postId) || seenInFlight.has(postId)) return;
  seenInFlight.add(postId);
  try {
    const r = doc(db, 'posts', postId, 'seen', me);
    const snap = await getDoc(r);
    if (!snap.exists()) await setDoc(r, { at: serverTimestamp() });
    seenLocal.add(postId);
    persistSeen();
  } finally {
    seenInFlight.delete(postId);
  }
}

export function watchSeen(postId: string, cb: (list: SeenEntry[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'posts', postId, 'seen'), orderBy('at', 'desc'), limit(500)),
    (snap) => cb(snap.docs.map((d) => ({ uid: d.id, at: ms(d.data({ serverTimestamps: 'estimate' }).at) }))),
    (e) => onError?.(e),
  );
}

/* Reactions */

export function watchMyReaction(postId: string, me: string, cb: (k: ReactionKind | null) => void): () => void {
  return onSnapshot(
    doc(db, 'posts', postId, 'reactions', me),
    (snap) => {
      const k = snap.exists() ? snap.data().kind : null;
      cb(isReaction(k) ? k : null);
    },
    () => cb(null),
  );
}

export interface Reactor {
  uid: string;
  kind: ReactionKind;
  at: number | null;
}

/** Everyone who reacted to a post, newest first. */
export function watchPostReactions(postId: string, cb: (list: Reactor[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'posts', postId, 'reactions'), orderBy('at', 'desc'), limit(500)),
    (snap) =>
      cb(
        snap.docs
          .map((d) => {
            const x = d.data({ serverTimestamps: 'estimate' });
            const k = isReaction(x.kind) ? x.kind : typeof x.kind === 'string' ? reactionKey(x.kind) : '';
            return { uid: d.id, kind: k, at: ms(x.at) };
          })
          .filter((r) => isReaction(r.kind)),
      ),
    () => cb([]),
  );
}

export async function setReaction(postId: string, me: string, kind: ReactionKind | null): Promise<void> {
  const r = doc(db, 'posts', postId, 'reactions', me);
  if (kind) await setDoc(r, { kind, at: serverTimestamp() });
  else await deleteDoc(r);
}

/* Comments */

export function watchComments(postId: string, cb: (list: Comment[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'posts', postId, 'comments'), orderBy('createdAt', 'asc'), limit(300)),
    (snap) =>
      cb(
        snap.docs.map((d) => {
          const x = d.data({ serverTimestamps: 'estimate' });
          return { id: d.id, authorId: str(x.authorId), text: str(x.text), createdAt: ms(x.createdAt), parentId: typeof x.parentId === 'string' && x.parentId ? x.parentId : null, reactions: toCommentReactions(x.reactions) };
        }),
      ),
    (e) => onError?.(e),
  );
}

const toCommentReactions = toReactionMap;

/** Adds a comment, or a reply to the top-level comment `parentId`. */
export async function addComment(postId: string, me: string, text: string, parentId: string | null = null): Promise<void> {
  await addDoc(collection(db, 'posts', postId, 'comments'), { authorId: me, text: text.trim(), createdAt: serverTimestamp(), ...(parentId ? { parentId } : {}) });
}

export async function reactToComment(postId: string, commentId: string, me: string, kind: ReactionKind | null): Promise<void> {
  await updateDoc(doc(db, 'posts', postId, 'comments', commentId), { [`reactions.${me}`]: kind ?? deleteField() });
}

export async function deleteComment(postId: string, commentId: string): Promise<void> {
  await deleteDoc(doc(db, 'posts', postId, 'comments', commentId));
}
