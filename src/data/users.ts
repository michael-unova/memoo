import {
  collection,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  setDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import { isTitle, type Mood } from '../lib/catalog';
import { normalizeHandle } from '../lib/ids';
import { prepareAvatar, randomName } from '../lib/media';
import type { Member } from './types';
import { ms, str, uploadBlob } from './util';

function toMember(id: string, d: Record<string, unknown>): Member {
  const mood = d.mood as Record<string, unknown> | undefined;
  return {
    uid: id,
    preferredName: str(d.preferredName, 'Someone'),
    nickname: str(d.nickname),
    handleLower: str(d.handleLower),
    photoURL: typeof d.photoURL === 'string' && d.photoURL ? d.photoURL : null,
    bio: str(d.bio),
    role: d.role === 'admin' || d.role === 'lead' ? d.role : 'member',
    title: isTitle(d.title) ? d.title : 'agent',
    team: str(d.team),
    status: d.status === 'removed' ? 'removed' : d.status === 'suspended' ? 'suspended' : 'active',
    statusReason: str(d.statusReason),
    mood:
      mood && typeof mood.key === 'string'
        ? { key: mood.key as Mood['key'], text: str(mood.text), expiresAt: ms(mood.expiresAt) ?? 0 }
        : null,
    createdAt: ms(d.createdAt),
  };
}

export async function getMember(uid: string): Promise<Member | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? toMember(snap.id, snap.data()) : null;
}

export function watchMember(uid: string, cb: (m: Member | null) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => cb(snap.exists() ? toMember(snap.id, snap.data()) : null),
    (e) => onError?.(e),
  );
}

export function watchMembers(cb: (list: Member[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'users'), where('status', '==', 'active')),
    (snap) => cb(snap.docs.map((d) => toMember(d.id, d.data())).sort((a, b) => a.preferredName.localeCompare(b.preferredName))),
    (e) => onError?.(e),
  );
}

/** Everyone, including suspended and removed people. Admins only. */
export function watchAllUsers(cb: (list: Member[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    collection(db, 'users'),
    (snap) => cb(snap.docs.map((d) => toMember(d.id, d.data())).sort((a, b) => a.preferredName.localeCompare(b.preferredName))),
    (e) => onError?.(e),
  );
}

export async function isHandleFree(raw: string, me: string): Promise<boolean> {
  const h = normalizeHandle(raw);
  const snap = await getDoc(doc(db, 'handles', h));
  return !snap.exists() || snap.data().uid === me;
}

export async function uploadAvatar(uid: string, file: File): Promise<string> {
  const img = await prepareAvatar(file);
  return uploadBlob(`avatars/${uid}/${randomName(img.ext)}`, img.blob, img.contentType);
}

export interface NewProfile {
  inviteCode: string;
  preferredName: string;
  nickname: string;
  photoURL: string | null;
  bio: string;
}

export async function createProfile(uid: string, p: NewProfile): Promise<void> {
  const handle = normalizeHandle(p.nickname);
  const batch = writeBatch(db);
  batch.set(doc(db, 'joins', uid), { code: p.inviteCode.trim(), at: serverTimestamp() });
  batch.set(doc(db, 'handles', handle), { uid });
  batch.set(doc(db, 'users', uid), {
    preferredName: p.preferredName.trim(),
    nickname: p.nickname.trim().replace(/^@+/, ''),
    handleLower: handle,
    photoURL: p.photoURL,
    bio: p.bio.trim(),
    role: 'member',
    status: 'active',
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}

export interface ProfileUpdate {
  preferredName: string;
  nickname: string;
  photoURL: string | null;
  bio: string;
}

export async function updateProfile(me: Member, p: ProfileUpdate): Promise<void> {
  const handle = normalizeHandle(p.nickname);
  const batch = writeBatch(db);
  if (handle !== me.handleLower) {
    batch.set(doc(db, 'handles', handle), { uid: me.uid });
    if (me.handleLower) batch.delete(doc(db, 'handles', me.handleLower));
  }
  batch.update(doc(db, 'users', me.uid), {
    preferredName: p.preferredName.trim(),
    nickname: p.nickname.trim().replace(/^@+/, ''),
    handleLower: handle,
    photoURL: p.photoURL,
    bio: p.bio.trim(),
  });
  await batch.commit();
}

export async function setMood(uid: string, mood: Mood | null): Promise<void> {
  await updateDoc(doc(db, 'users', uid), {
    mood: mood ? { key: mood.key, text: mood.text.trim().slice(0, 40), expiresAt: mood.expiresAt } : deleteField(),
  });
}

/* Admin */

export async function getInviteCode(): Promise<string> {
  const snap = await getDoc(doc(db, 'config', 'app'));
  return snap.exists() ? str(snap.data().inviteCode) : '';
}

export async function setInviteCode(code: string): Promise<void> {
  await setDoc(doc(db, 'config', 'app'), { inviteCode: code.trim() }, { merge: true });
}


