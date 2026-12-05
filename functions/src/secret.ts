import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';
import { randomInt } from 'crypto';
import { clip, mgParts, nameOf, notify, push, todayMG } from './index';

/* Secret friend (Secret Santa and other themes): the draw and the reveal happen here, so nobody can see who got whom. */

const GIVER: Record<string, string> = { santa: 'Santa', women: 'secret friend', valentine: 'Valentine', easter: 'Bunny', independence: 'secret friend', kindness: 'secret friend', custom: 'secret friend' };

const giverOf = (theme: unknown) => GIVER[String(theme)] ?? 'secret friend';
const secretOf = (theme: unknown) => {
  const g = giverOf(theme);
  return g.startsWith('secret') ? g : `secret ${g}`;
};

/** One circle through everyone, so nobody draws themselves and nobody is left out. */
function drawCircle(members: string[]): Record<string, string> {
  const x = [...members];
  for (let i = x.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [x[i], x[j]] = [x[j], x[i]];
  }
  const out: Record<string, string> = {};
  x.forEach((u, i) => (out[u] = x[(i + 1) % x.length]));
  return out;
}

async function draw(id: string): Promise<void> {
  const db = getFirestore();
  const ref = db.collection('secrets').doc(id);
  const result = await db.runTransaction(async (tx) => {
    const s = (await tx.get(ref)).data();
    if (!s || (s.status !== 'open' && s.status !== 'drawing')) return null;
    const members: string[] = Array.isArray(s.members) ? Array.from(new Set(s.members.filter((u: unknown) => typeof u === 'string'))) : [];
    if (members.length < 3) {
      tx.update(ref, { status: 'cancelled', error: 'Not enough people joined (at least 3 are needed).' });
      return { s, members, pairs: null as Record<string, string> | null };
    }
    const pairs = drawCircle(members);
    for (const [from, to] of Object.entries(pairs)) tx.set(ref.collection('pairs').doc(from), { to, at: FieldValue.serverTimestamp() });
    tx.update(ref, { status: 'drawn', error: '', drawnAt: FieldValue.serverTimestamp() });
    return { s, members, pairs };
  });
  if (!result) return;
  const { s, members, pairs } = result;
  const link = `/secret/${id}`;
  if (!pairs) {
    await notify(members, { type: 'secret', actorId: 'memoo', text: `${String(s.title)} was cancelled: not enough people joined.`, link });
    return;
  }
  // Never put the name in the push: it would show on the lock screen.
  await notify(members, { type: 'secret', actorId: 'memoo', text: `The names are drawn for ${String(s.title)}! Open it to see who you are the ${secretOf(s.theme)} of.`, link });
  await push(members, { title: `${String(s.title)}: the names are drawn!`, body: `Tap to see who you are the ${secretOf(s.theme)} of. Shhh…`, link, tag: `secret-${id}` });
  logger.info('Secret friend drawn', { id, people: members.length });
}

async function reveal(id: string): Promise<void> {
  const db = getFirestore();
  const ref = db.collection('secrets').doc(id);
  const pairs = await ref.collection('pairs').get();
  const list = pairs.docs.map((d) => ({ from: d.id, to: String(d.get('to') ?? '') })).filter((p) => p.to);
  const s = await db.runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    if (!cur || (cur.status !== 'drawn' && cur.status !== 'revealing')) return null;
    tx.update(ref, { status: 'revealed', reveal: list, revealedAt: FieldValue.serverTimestamp() });
    return cur;
  });
  if (!s) return;
  const members: string[] = Array.isArray(s.members) ? s.members : [];
  const giver = giverOf(s.theme);
  const link = `/secret/${id}`;
  await notify(members, { type: 'secret', actorId: 'memoo', text: `The big reveal! See who was your ${giver} in ${String(s.title)}.`, link });
  await push(members, { title: `${String(s.title)}: the big reveal!`, body: `Find out who your ${giver} was`, link, tag: `secret-${id}` });
}

export const onSecretCreated = onDocumentCreated('secrets/{id}', async (event) => {
  const s = event.data?.data();
  if (!s) return;
  const organiser = String(s.organiserId);
  let invited: string[] = Array.isArray(s.invited) ? s.invited : [];
  if (invited.length === 0) {
    const users = await getFirestore().collection('users').where('status', '==', 'active').select().get();
    invited = users.docs.map((d) => d.id);
  }
  invited = invited.filter((u) => u !== organiser);
  const who = await nameOf(organiser);
  const link = `/secret/${event.params.id}`;
  await notify(invited, { type: 'secret', actorId: organiser, text: `${who} started ${String(s.title)}. Join before ${String(s.joinUntil)}!`, link });
  await push(invited, { title: `${who} started ${String(s.title)}`, body: 'Join the game: Memoo draws the names in secret', link, tag: `secret-${event.params.id}` });
});

export const onSecretUpdated = onDocumentUpdated('secrets/{id}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after || before.status === after.status) return;
  if (after.status === 'drawing') await draw(event.params.id);
  else if (after.status === 'revealing') await reveal(event.params.id);
  else if (after.status === 'cancelled' && before.status !== 'cancelled') {
    const members: string[] = Array.isArray(after.members) ? after.members : [];
    await notify(members, { type: 'secret', actorId: String(after.organiserId), text: `${String(after.title)} was cancelled.`, link: '/' });
  }
});

/** Anonymous messages: the push never says who the giver is. */
export const onSecretMessage = onDocumentCreated('secrets/{id}/threads/{receiver}/messages/{mid}', async (event) => {
  const m = event.data?.data();
  if (!m) return;
  const { id, receiver } = event.params;
  const db = getFirestore();
  const s = (await db.collection('secrets').doc(id).get()).data();
  if (!s) return;
  const text = clip(String(m.text ?? ''), 100);
  if (m.from === 'santa') {
    await push([receiver], { title: `Your ${secretOf(s.theme)} wrote to you`, body: text, link: `/secret/${id}/chat/mine`, tag: `secret-chat-${id}-mine` });
  } else {
    const giverSnap = await db.collection('secrets').doc(id).collection('pairs').where('to', '==', receiver).limit(1).get();
    const from = giverSnap.docs[0]?.id;
    if (from) await push([from], { title: `${await nameOf(receiver)} replied`, body: text, link: `/secret/${id}/chat/give`, tag: `secret-chat-${id}-give` });
  }
});

/** Every 5 minutes: draw at 20:00 on the last day to join, reveal at 17:00 on gift day (Madagascar time). */
export async function secretSchedule(): Promise<void> {
  const db = getFirestore();
  const p = mgParts();
  const today = todayMG();
  const open = await db.collection('secrets').where('status', '==', 'open').get();
  for (const d of open.docs) {
    const until = String(d.get('joinUntil'));
    if (until < today || (until === today && p.hh >= 20)) await draw(d.id).catch((err) => logger.error('draw failed', { id: d.id, err: String(err) }));
  }
  const drawn = await db.collection('secrets').where('status', '==', 'drawn').get();
  for (const d of drawn.docs) {
    const gift = String(d.get('giftDay'));
    if (gift < today || (gift === today && p.hh >= 17)) await reveal(d.id).catch((err) => logger.error('reveal failed', { id: d.id, err: String(err) }));
  }
  // A draw left half-way (for example after a crash) is finished on the next run.
  const stuck = await db.collection('secrets').where('status', '==', 'drawing').get();
  for (const d of stuck.docs) await draw(d.id).catch(() => undefined);
}
