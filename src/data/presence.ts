import { onDisconnect, onValue, ref, remove, serverTimestamp, set } from 'firebase/database';
import { rtdb } from '../firebase';

/** Keeps status/{uid} = online while this device is connected. Returns a stop function. */
export function startPresence(uid: string): () => void {
  const statusRef = ref(rtdb, `status/${uid}`);
  const connectedRef = ref(rtdb, '.info/connected');
  const off = onValue(connectedRef, (snap) => {
    if (snap.val() !== true) return;
    onDisconnect(statusRef)
      .set({ state: 'offline', at: serverTimestamp() })
      .then(() => set(statusRef, { state: 'online', at: serverTimestamp() }))
      .catch(() => undefined);
  });
  return () => {
    off();
    set(statusRef, { state: 'offline', at: serverTimestamp() }).catch(() => undefined);
  };
}

export interface Presence {
  online: boolean;
  at: number | null;
}

export function watchPresence(uid: string, cb: (p: Presence) => void): () => void {
  return onValue(
    ref(rtdb, `status/${uid}`),
    (snap) => {
      const v = snap.val() as { state?: string; at?: number } | null;
      cb({ online: v?.state === 'online', at: typeof v?.at === 'number' ? v.at : null });
    },
    () => cb({ online: false, at: null }),
  );
}

export async function setTyping(conversationId: string, uid: string, typing: boolean): Promise<void> {
  const r = ref(rtdb, `typing/${conversationId}/${uid}`);
  if (typing) {
    await set(r, serverTimestamp());
    await onDisconnect(r).remove();
  } else {
    await remove(r);
  }
}

const TYPING_STALE_MS = 8000;

/** Calls back with the uids currently typing in a conversation, excluding me. */
export function watchTyping(conversationId: string, me: string, cb: (uids: string[]) => void): () => void {
  let latest: Record<string, number> = {};
  const emit = () => {
    const now = Date.now();
    cb(Object.entries(latest).filter(([uid, at]) => uid !== me && now - at < TYPING_STALE_MS).map(([uid]) => uid));
  };
  const off = onValue(
    ref(rtdb, `typing/${conversationId}`),
    (snap) => {
      latest = (snap.val() as Record<string, number> | null) ?? {};
      emit();
    },
    () => cb([]),
  );
  const timer = window.setInterval(emit, 2000);
  return () => {
    off();
    window.clearInterval(timer);
  };
}
