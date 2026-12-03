import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { db, storage } from '../firebase';
import { randomName } from '../lib/media';
import { clampClip, clipEnd, DEFAULT_CLIP } from '../lib/clip';
import type { MusicRef, Sound } from './types';
import { ms, str, uploadBlob } from './util';

export const MAX_SONG_BYTES = 15 * 1024 * 1024;

export function toMusic(v: unknown): MusicRef | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>;
  if (typeof x.url !== 'string' || typeof x.soundId !== 'string') return null;
  const start = Math.max(0, Number(x.start) || 0);
  return { soundId: x.soundId, title: str(x.title, 'Song'), artist: str(x.artist), url: x.url, start, end: clipEnd(start, Number(x.end)) };
}

export function watchSounds(cb: (list: Sound[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'sounds'), orderBy('createdAt', 'desc'), limit(300)),
    (snap) =>
      cb(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            title: str(x.title, 'Song'),
            artist: str(x.artist),
            url: str(x.url),
            path: str(x.path),
            seconds: Number(x.seconds) || 0,
            kind: x.kind === 'library' ? 'library' : 'team',
            uploadedBy: str(x.uploadedBy),
            source: str(x.source),
            createdAt: ms(x.createdAt),
          } satisfies Sound;
        }),
      ),
    (e) => onError?.(e),
  );
}

function audioSeconds(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    a.preload = 'metadata';
    a.onloadedmetadata = () => {
      const d = Number.isFinite(a.duration) ? a.duration : 0;
      URL.revokeObjectURL(url);
      resolve(Math.round(d));
    };
    a.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    a.src = url;
  });
}

export interface NewSound {
  file: File;
  title: string;
  artist: string;
  kind: 'team' | 'library';
  source: string;
}

export async function uploadSound(uid: string, s: NewSound): Promise<void> {
  if (!s.file.type.startsWith('audio/')) throw new Error('Choose an audio file (MP3, M4A, WAV…)');
  if (s.file.size > MAX_SONG_BYTES) throw new Error('The song is too large (max 15 MB)');
  const seconds = await audioSeconds(s.file);
  const ext = (s.file.name.split('.').pop() ?? 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
  const path = `sounds/${uid}/${randomName(ext)}`;
  const url = await uploadBlob(path, s.file, s.file.type);
  await addDoc(collection(db, 'sounds'), {
    title: s.title.trim().slice(0, 80),
    artist: s.artist.trim().slice(0, 60),
    url,
    path,
    seconds,
    kind: s.kind,
    uploadedBy: uid,
    rightsConfirmed: true,
    source: s.source.trim().slice(0, 120),
    createdAt: serverTimestamp(),
  });
}

export async function deleteSound(s: Sound): Promise<void> {
  await deleteDoc(doc(db, 'sounds', s.id));
  await deleteObject(ref(storage, s.path)).catch(() => undefined);
}

export function musicFromSound(s: Sound, start = 0, end = start + DEFAULT_CLIP): MusicRef {
  const part = clampClip(start, end, s.seconds, 'both');
  return { soundId: s.id, title: s.title, artist: s.artist, url: s.url, start: part.start, end: part.end };
}
