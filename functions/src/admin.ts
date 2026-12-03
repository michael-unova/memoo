import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

/* Team admin actions. Done on the server so nicknames stay unique, the last admin is never locked out,
   suspended people are signed out everywhere, and every change is written to the admin log. */

export const TITLES = ['agent', 'teamlead', 'sup', 'cdp', 'manager', 'trainer', 'quality', 'wfm', 'hr', 'it', 'other'] as const;
const ROLES = ['member', 'lead', 'admin'] as const;
const HANDLE = /^[a-z0-9._]{3,20}$/;

type Action =
  | { action: 'update'; uid: string; preferredName?: string; nickname?: string; title?: string; team?: string; role?: string }
  | { action: 'suspend'; uid: string; reason?: string }
  | { action: 'reactivate'; uid: string }
  | { action: 'remove'; uid: string; reason?: string };

function clean(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export const adminUser = onCall({ cors: true }, async (req) => {
  const db = getFirestore();
  const caller = req.auth?.uid;
  if (!caller) throw new HttpsError('unauthenticated', 'Sign in first.');
  const me = await db.collection('users').doc(caller).get();
  if (me.get('status') !== 'active' || me.get('role') !== 'admin') throw new HttpsError('permission-denied', 'Only admins can do this.');

  const data = (req.data ?? {}) as Action;
  const uid = clean(data.uid, 128);
  if (!uid) throw new HttpsError('invalid-argument', 'Missing person.');
  const ref = db.collection('users').doc(uid);
  const self = uid === caller;

  const otherActiveAdmins = async () =>
    (await db.collection('users').where('role', '==', 'admin').where('status', '==', 'active').get()).docs.filter((d) => d.id !== uid).length;

  const log = (action: string, detail: string) =>
    db.collection('adminLog').add({ actorId: caller, targetId: uid, action, detail: detail.slice(0, 300), at: FieldValue.serverTimestamp() });

  const signOutEverywhere = async () => {
    await getAuth().revokeRefreshTokens(uid).catch(() => undefined);
    const tokens = await ref.collection('tokens').get();
    await Promise.all(tokens.docs.map((t) => t.ref.delete()));
  };

  switch (data.action) {
    case 'update': {
      const changes: string[] = [];
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) throw new HttpsError('not-found', 'This person does not exist.');
        const update: Record<string, unknown> = {};

        if (data.preferredName !== undefined) {
          const name = clean(data.preferredName, 30);
          if (name.length < 2) throw new HttpsError('invalid-argument', 'The name needs at least 2 characters.');
          if (name !== snap.get('preferredName')) {
            update.preferredName = name;
            changes.push(`name: ${name}`);
          }
        }

        if (data.nickname !== undefined) {
          const nick = clean(data.nickname, 21).replace(/^@/, '');
          const lower = nick.toLowerCase();
          if (!HANDLE.test(lower) || /^[._]|[._]$/.test(lower) || /[._]{2}/.test(lower)) throw new HttpsError('invalid-argument', 'Nickname: 3 to 20 letters, numbers, dot or underscore.');
          const old = String(snap.get('handleLower') ?? '');
          if (lower !== old) {
            const taken = await tx.get(db.collection('handles').doc(lower));
            if (taken.exists && taken.get('uid') !== uid) throw new HttpsError('already-exists', `@${nick} is already taken.`);
            tx.set(db.collection('handles').doc(lower), { uid });
            if (old) tx.delete(db.collection('handles').doc(old));
          }
          if (nick !== snap.get('nickname')) {
            update.nickname = nick;
            update.handleLower = lower;
            changes.push(`nickname: @${nick}`);
          }
        }

        if (data.title !== undefined) {
          if (!(TITLES as readonly string[]).includes(data.title)) throw new HttpsError('invalid-argument', 'Unknown job title.');
          if (data.title !== snap.get('title')) {
            update.title = data.title;
            changes.push(`job: ${data.title}`);
          }
        }

        if (data.team !== undefined) {
          const team = clean(data.team, 40);
          if (team !== (snap.get('team') ?? '')) {
            update.team = team;
            changes.push(`team: ${team || 'none'}`);
          }
        }

        if (data.role !== undefined) {
          if (!(ROLES as readonly string[]).includes(data.role)) throw new HttpsError('invalid-argument', 'Unknown access level.');
          if (data.role !== snap.get('role')) {
            if (snap.get('role') === 'admin' && data.role !== 'admin' && (await otherActiveAdmins()) === 0) {
              throw new HttpsError('failed-precondition', 'Memoo needs at least one admin. Make someone else admin first.');
            }
            update.role = data.role;
            changes.push(`access: ${data.role}`);
          }
        }

        if (Object.keys(update).length) tx.update(ref, update);
      });
      if (changes.length) await log('update', changes.join(', '));
      return { ok: true, changed: changes.length };
    }

    case 'suspend':
    case 'remove': {
      if (self) throw new HttpsError('failed-precondition', 'You cannot do this to yourself.');
      const snap = await ref.get();
      if (!snap.exists) throw new HttpsError('not-found', 'This person does not exist.');
      if (snap.get('role') === 'admin' && (await otherActiveAdmins()) === 0) throw new HttpsError('failed-precondition', 'Memoo needs at least one admin.');
      const status = data.action === 'suspend' ? 'suspended' : 'removed';
      const reason = clean(data.reason, 200);
      await ref.update({ status, statusReason: reason, statusAt: FieldValue.serverTimestamp() });
      await signOutEverywhere();
      await log(data.action, reason || '');
      return { ok: true };
    }

    case 'reactivate': {
      const snap = await ref.get();
      if (!snap.exists) throw new HttpsError('not-found', 'This person does not exist.');
      await ref.update({ status: 'active', statusReason: '', statusAt: FieldValue.serverTimestamp() });
      await log('reactivate', '');
      return { ok: true };
    }

    default:
      throw new HttpsError('invalid-argument', 'Unknown action.');
  }
});
