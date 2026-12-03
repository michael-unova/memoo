import {
  arrayRemove,
  arrayUnion,
  collection,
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
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { db } from '../firebase';
import { dmId } from '../lib/ids';
import { prepareImage, randomName } from '../lib/media';
import type { VoiceResult } from '../lib/voice';
import { toImages, toVoice } from './posts';
import type { Conversation, LastMessage, Message, MessageKind } from './types';
import { ms, msMap, str, strArr, uploadResumable } from './util';

function toConversation(id: string, d: DocumentData): Conversation {
  const lm = d.lastMessage as Record<string, unknown> | undefined;
  const last: LastMessage | null = lm
    ? { text: str(lm.text), senderId: str(lm.senderId), kind: (str(lm.kind, 'text') as MessageKind), at: ms(lm.at) }
    : null;
  return {
    id,
    type: d.type === 'group' ? 'group' : 'dm',
    members: strArr(d.members),
    admins: strArr(d.admins),
    name: str(d.name),
    photoURL: typeof d.photoURL === 'string' && d.photoURL ? d.photoURL : null,
    createdBy: str(d.createdBy),
    lastMessage: last,
    updatedAt: ms(d.updatedAt),
    reads: msMap(d.reads),
    delivered: msMap(d.delivered),
  };
}

export function watchMyConversations(me: string, cb: (list: Conversation[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'conversations'), where('members', 'array-contains', me), orderBy('updatedAt', 'desc'), limit(200)),
    (snap) => cb(snap.docs.map((d) => toConversation(d.id, d.data({ serverTimestamps: 'estimate' })))),
    (e) => onError?.(e),
  );
}

export function watchConversation(id: string, cb: (c: Conversation | null) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    doc(db, 'conversations', id),
    (snap) => cb(snap.exists() ? toConversation(snap.id, snap.data({ serverTimestamps: 'estimate' })) : null),
    (e) => onError?.(e),
  );
}

/** Returns the id of the direct chat with `other`, creating it on first use. */
export async function openDirect(me: string, other: string): Promise<string> {
  const id = dmId(me, other);
  const r = doc(db, 'conversations', id);
  let exists = false;
  try {
    exists = (await getDoc(r)).exists();
  } catch {
    exists = false; // reading a chat that does not exist yet is refused by the rules
  }
  if (!exists) {
    await setDoc(r, {
      type: 'dm',
      members: [me, other].sort(),
      admins: [],
      name: '',
      photoURL: null,
      createdBy: me,
      lastMessage: null,
      updatedAt: serverTimestamp(),
      reads: { [me]: serverTimestamp() },
      delivered: {},
    });
  }
  return id;
}

export async function createGroup(me: string, name: string, members: string[], photo: File | null): Promise<string> {
  const id = `g_${doc(collection(db, 'conversations')).id}`;
  let photoURL: string | null = null;
  if (photo) {
    const img = await prepareImage(photo);
    photoURL = await uploadResumable(`groups/${id}/${randomName(img.ext)}`, img.blob, img.contentType);
  }
  const all = Array.from(new Set([me, ...members]));
  const batch = writeBatch(db);
  batch.set(doc(db, 'conversations', id), {
    type: 'group',
    members: all,
    admins: [me],
    name: name.trim(),
    photoURL,
    createdBy: me,
    lastMessage: { text: `created "${name.trim()}"`, senderId: me, kind: 'system', at: serverTimestamp() },
    updatedAt: serverTimestamp(),
    reads: { [me]: serverTimestamp() },
    delivered: {},
  });
  batch.set(doc(collection(db, 'conversations', id, 'messages')), {
    senderId: me,
    kind: 'system',
    text: `created "${name.trim()}"`,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  return id;
}

export async function addGroupMembers(id: string, me: string, uids: string[], names: string): Promise<void> {
  const batch = writeBatch(db);
  const text = `added ${names}`;
  batch.update(doc(db, 'conversations', id), {
    members: arrayUnion(...uids),
    lastMessage: { text, senderId: me, kind: 'system', at: serverTimestamp() },
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(collection(db, 'conversations', id, 'messages')), { senderId: me, kind: 'system', text, createdAt: serverTimestamp() });
  await batch.commit();
}

export async function leaveGroup(id: string, me: string): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'conversations', id, 'messages')), { senderId: me, kind: 'system', text: 'left the group', createdAt: serverTimestamp() });
  batch.update(doc(db, 'conversations', id), {
    members: arrayRemove(me),
    admins: arrayRemove(me),
    lastMessage: { text: 'left the group', senderId: me, kind: 'system', at: serverTimestamp() },
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function renameGroup(id: string, me: string, name: string): Promise<void> {
  const batch = writeBatch(db);
  const text = `renamed the group to "${name.trim()}"`;
  batch.update(doc(db, 'conversations', id), {
    name: name.trim(),
    lastMessage: { text, senderId: me, kind: 'system', at: serverTimestamp() },
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(collection(db, 'conversations', id, 'messages')), { senderId: me, kind: 'system', text, createdAt: serverTimestamp() });
  await batch.commit();
}

function toMessage(id: string, d: DocumentData, pending: boolean): Message {
  const kind = str(d.kind, 'text');
  return {
    id,
    senderId: str(d.senderId),
    kind: kind === 'image' || kind === 'voice' || kind === 'system' ? kind : 'text',
    text: str(d.text),
    image: toImages(d.image ? [d.image] : [])[0] ?? null,
    voice: toVoice(d.voice),
    createdAt: ms(d.createdAt),
    pending,
  };
}

export function watchMessages(id: string, max: number, cb: (list: Message[], hasMore: boolean) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'conversations', id, 'messages'), orderBy('createdAt', 'desc'), limit(max)),
    { includeMetadataChanges: true },
    (snap) => {
      const list = snap.docs
        .map((d) => toMessage(d.id, d.data({ serverTimestamps: 'estimate' }), d.metadata.hasPendingWrites))
        .reverse();
      cb(list, snap.size >= max);
    },
    (e) => onError?.(e),
  );
}

function preview(kind: MessageKind, text: string): string {
  if (kind === 'image') return text ? `Photo: ${text}` : 'Photo';
  if (kind === 'voice') return 'Voice note';
  return text;
}

async function send(id: string, me: string, data: Record<string, unknown>, kind: MessageKind, text: string): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'conversations', id, 'messages')), { ...data, senderId: me, kind, text, createdAt: serverTimestamp() });
  batch.update(doc(db, 'conversations', id), {
    lastMessage: { text: preview(kind, text).slice(0, 120), senderId: me, kind, at: serverTimestamp() },
    updatedAt: serverTimestamp(),
    [`reads.${me}`]: serverTimestamp(),
  });
  await batch.commit();
}

export const MAX_MESSAGE_LENGTH = 4000;

export function sendText(id: string, me: string, text: string): Promise<void> {
  return send(id, me, {}, 'text', text.trim().slice(0, MAX_MESSAGE_LENGTH));
}

export async function sendImage(id: string, me: string, file: File, caption: string): Promise<void> {
  const img = await prepareImage(file);
  const path = `chats/${id}/${me}/${randomName(img.ext)}`;
  const url = await uploadResumable(path, img.blob, img.contentType);
  await send(id, me, { image: { url, path, width: img.width, height: img.height } }, 'image', caption.trim().slice(0, 1000));
}

export async function sendVoice(id: string, me: string, v: VoiceResult): Promise<void> {
  const path = `chats/${id}/${me}/${randomName(v.ext)}`;
  const url = await uploadResumable(path, v.blob, v.contentType);
  await send(id, me, { voice: { url, path, seconds: Math.round(v.seconds * 10) / 10, contentType: v.contentType, peaks: v.peaks } }, 'voice', '');
}

export async function markRead(id: string, me: string): Promise<void> {
  await updateDoc(doc(db, 'conversations', id), { [`reads.${me}`]: serverTimestamp(), [`delivered.${me}`]: serverTimestamp() });
}

export async function markDelivered(id: string, me: string): Promise<void> {
  await updateDoc(doc(db, 'conversations', id), { [`delivered.${me}`]: serverTimestamp() });
}
