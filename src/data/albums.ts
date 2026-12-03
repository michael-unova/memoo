import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { db, storage } from '../firebase';
import { prepareImage, randomName } from '../lib/media';
import { toImages } from './posts';
import type { Album, AlbumPhoto } from './types';
import { ms, str, uploadResumable } from './util';

export function toAlbum(id: string, x: Record<string, unknown>): Album {
  return {
    id,
    title: str(x.title, 'Album'),
    eventDate: typeof x.eventDate === 'string' ? x.eventDate : null,
    createdBy: str(x.createdBy),
    cover: toImages(x.cover ? [x.cover] : [])[0] ?? null,
    previews: toImages(x.previews),
    photoCount: Number(x.photoCount) || 0,
    contributorCount: Number(x.contributorCount) || 0,
    updatedAt: ms(x.updatedAt),
    createdAt: ms(x.createdAt),
  };
}

export function watchAlbums(cb: (list: Album[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'albums'), orderBy('updatedAt', 'desc'), limit(100)),
    (snap) => cb(snap.docs.map((d) => toAlbum(d.id, d.data({ serverTimestamps: 'estimate' })))),
    (e) => onError?.(e),
  );
}

export function watchAlbum(id: string, cb: (a: Album | null) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    doc(db, 'albums', id),
    (snap) => cb(snap.exists() ? toAlbum(snap.id, snap.data({ serverTimestamps: 'estimate' })) : null),
    (e) => onError?.(e),
  );
}

export function watchAlbumPhotos(id: string, max: number, cb: (list: AlbumPhoto[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'albums', id, 'photos'), orderBy('createdAt', 'desc'), limit(max)),
    (snap) =>
      cb(
        snap.docs
          .map((d) => {
            const x = d.data({ serverTimestamps: 'estimate' });
            const image = toImages([x.image])[0];
            return image ? { id: d.id, image, uploadedBy: str(x.uploadedBy), createdAt: ms(x.createdAt) } : null;
          })
          .filter((p): p is AlbumPhoto => !!p),
      ),
    (e) => onError?.(e),
  );
}

export async function createAlbum(uid: string, title: string, eventDate: string | null): Promise<string> {
  const r = await addDoc(collection(db, 'albums'), {
    title: title.trim().slice(0, 60),
    eventDate,
    createdBy: uid,
    cover: null,
    previews: [],
    photoCount: 0,
    contributorCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return r.id;
}

export async function addAlbumPhotos(albumId: string, uid: string, files: File[], onProgress?: (done: number, total: number) => void): Promise<number> {
  let ok = 0;
  for (let i = 0; i < files.length; i++) {
    onProgress?.(i, files.length);
    try {
      const img = await prepareImage(files[i]);
      const path = `albums/${albumId}/${uid}/${randomName(img.ext)}`;
      const url = await uploadResumable(path, img.blob, img.contentType);
      await addDoc(collection(db, 'albums', albumId, 'photos'), {
        image: { url, path, width: img.width, height: img.height },
        uploadedBy: uid,
        createdAt: serverTimestamp(),
      });
      ok++;
    } catch {
      // keep going with the other photos
    }
  }
  onProgress?.(files.length, files.length);
  return ok;
}

export async function deleteAlbumPhoto(albumId: string, p: AlbumPhoto): Promise<void> {
  await deleteDoc(doc(db, 'albums', albumId, 'photos', p.id));
  await deleteObject(ref(storage, p.image.path)).catch(() => undefined);
}

export async function deleteAlbum(albumId: string): Promise<void> {
  await deleteDoc(doc(db, 'albums', albumId));
}
