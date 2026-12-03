import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { app, db } from '../firebase';
import type { Role, TitleKey } from './types';
import { ms, str } from './util';

export type AdminRequest =
  | { action: 'update'; uid: string; preferredName?: string; nickname?: string; title?: TitleKey; team?: string; role?: Role }
  | { action: 'suspend'; uid: string; reason?: string }
  | { action: 'reactivate'; uid: string }
  | { action: 'remove'; uid: string; reason?: string };

/** Runs an admin action on the server (Cloud Function "adminUser"). */
export async function adminAction(req: AdminRequest): Promise<void> {
  const { getFunctions, httpsCallable } = await import('firebase/functions');
  const call = httpsCallable(getFunctions(app, 'europe-west1'), 'adminUser');
  try {
    await call(req);
  } catch (e) {
    const err = e as { code?: string; message?: string };
    if (err.code === 'functions/not-found' || err.code === 'functions/internal') {
      throw new Error(err.message && err.message !== 'internal' ? err.message : 'The admin service is not deployed yet. Run the functions deploy.');
    }
    throw new Error(err.message || 'Something went wrong.');
  }
}

export interface AdminLogEntry {
  id: string;
  actorId: string;
  targetId: string;
  action: 'update' | 'suspend' | 'reactivate' | 'remove';
  detail: string;
  at: number | null;
}

export function watchAdminLog(cb: (list: AdminLogEntry[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'adminLog'), orderBy('at', 'desc'), limit(100)),
    (snap) =>
      cb(
        snap.docs.map((d) => {
          const x = d.data({ serverTimestamps: 'estimate' });
          const action = ['update', 'suspend', 'reactivate', 'remove'].includes(x.action) ? x.action : 'update';
          return { id: d.id, actorId: str(x.actorId), targetId: str(x.targetId), action, detail: str(x.detail), at: ms(x.at) };
        }),
      ),
    (e) => onError?.(e),
  );
}
