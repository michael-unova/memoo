import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';
import { randomInt } from 'crypto';
import { isoUTC, mgParts, notify, push, todayMG } from './index';

/* Memoo o'clock: once a day, at a random moment, everyone gets 2 minutes to post what they are doing. */

const MG_OFFSET = 3 * 3600 * 1000;
const WINDOW_MS = 2 * 60_000;
const GRACE_MS = 60_000; // uploads on a slow network

function hm(v: unknown, fallback: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(typeof v === 'string' ? v : fallback) ?? /^(\d{1,2}):(\d{2})$/.exec(fallback)!;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}

/** Runs every minute: picks today's secret moment once, then fires it. */
export async function memooClock(): Promise<void> {
  const db = getFirestore();
  const now = Date.now();
  const today = todayMG(now);
  const planRef = db.collection('clockPlan').doc(today);
  let plan = (await planRef.get()).data();

  if (!plan) {
    const cfg = (await db.collection('config').doc('app').get()).data() ?? {};
    if (cfg.clockOn === false) return;
    const p = mgParts(now);
    const midnight = Date.UTC(p.y, p.m, p.d) - MG_OFFSET;
    let from = midnight + hm(cfg.clockFrom, '11:00') * 60_000;
    const to = midnight + hm(cfg.clockTo, '19:00') * 60_000;
    from = Math.max(from, now + 5 * 60_000);
    const at = from < to ? from + randomInt(Math.floor((to - from) / 60_000) + 1) * 60_000 : 0;
    const created = await planRef.create({ at, sent: false, skipped: at === 0 }).then(() => true).catch(() => false);
    if (!created) return;
    plan = { at, sent: false };
    logger.info("Memoo o'clock planned", { today, at: at ? new Date(at + MG_OFFSET).toISOString().slice(11, 16) : 'skipped' });
  }
  if (!plan.at || plan.sent || plan.at > now) return;

  const fire = await db.runTransaction(async (tx) => {
    const cur = (await tx.get(planRef)).data();
    if (!cur || cur.sent) return false;
    tx.update(planRef, { sent: true });
    tx.set(db.collection('clock').doc(today), { at: cur.at, sent: true });
    return true;
  });
  if (!fire) return;
  const users = await db.collection('users').where('status', '==', 'active').select().get();
  const all = users.docs.map((d) => d.id);
  await push(all, { title: "⏰ It's Memoo o'clock!", body: '2 minutes to show what you are doing right now. No filters, no retakes.', link: '/clock/camera', tag: `clock-${today}`, urgent: true });
}

function yesterdayOf(date: string): string {
  return isoUTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) - 1);
}

export const onShotCreated = onDocumentCreated('clock/{date}/shots/{uid}', async (event) => {
  const snap = event.data;
  const shot = snap?.data();
  if (!snap || !shot) return;
  const { date, uid } = event.params;
  const db = getFirestore();
  const moment = Number((await db.collection('clock').doc(date).get()).get('at')) || 0;
  const postedAt = shot.at instanceof Timestamp ? shot.at.toMillis() : Date.now();
  const late = !moment || postedAt > moment + WINDOW_MS + GRACE_MS;
  if (shot.late !== late) await snap.ref.update({ late });

  const url = typeof shot.back?.url === 'string' ? shot.back.url : '';
  await db.runTransaction(async (tx) => {
    const ref = db.collection('clockStats').doc(uid);
    const cur = (await tx.get(ref)).data() ?? {};
    if (cur.days && cur.days[date]) return;
    const last = typeof cur.last === 'string' ? cur.last : '';
    const streak = last === date ? Number(cur.streak) || 1 : last === yesterdayOf(date) ? (Number(cur.streak) || 0) + 1 : 1;
    tx.set(
      ref,
      {
        streak,
        best: Math.max(Number(cur.best) || 0, streak),
        total: FieldValue.increment(1),
        onTime: FieldValue.increment(late ? 0 : 1),
        last: date > last ? date : last,
        days: { [date]: { url, late } },
      },
      { merge: true },
    );
  });

  // A friendly nudge for milestones.
  const stats = (await db.collection('clockStats').doc(uid).get()).data();
  const streak = Number(stats?.streak) || 0;
  if ([3, 7, 14, 30, 50, 100].includes(streak)) {
    await notify([uid], { type: 'clock', actorId: 'memoo', text: `🔥 ${streak} days in a row of Memoo o'clock! Keep it going.`, link: `/clock/album/${uid}` });
  }
});

