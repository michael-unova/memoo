import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onDocumentCreated, onDocumentDeleted, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';

// Keep this region the same as your Firestore database location.
setGlobalOptions({ region: 'europe-west1', maxInstances: 10 });

initializeApp();
const db = getFirestore();

const REACTIONS = ['like', 'love', 'haha', 'thanks'];
const TYPE_LABEL: Record<string, string> = { info: 'Info', event: 'Event', dresscode: 'Dress code', urgent: 'URGENT' };

interface PushMessage {
  title: string;
  body: string;
  link: string;
  tag: string;
  urgent?: boolean;
}

async function tokensFor(uids: string[]): Promise<{ token: string; uid: string }[]> {
  const out: { token: string; uid: string }[] = [];
  for (let i = 0; i < uids.length; i += 20) {
    const chunk = uids.slice(i, i + 20);
    const snaps = await Promise.all(chunk.map((uid) => db.collection('users').doc(uid).collection('tokens').get()));
    snaps.forEach((s, j) => s.docs.forEach((d) => out.push({ token: d.id, uid: chunk[j] })));
  }
  return out;
}

async function push(uids: string[], msg: PushMessage): Promise<void> {
  if (uids.length === 0) return;
  const targets = await tokensFor(uids);
  for (let i = 0; i < targets.length; i += 500) {
    const batch = targets.slice(i, i + 500);
    const res = await getMessaging().sendEachForMulticast({
      tokens: batch.map((t) => t.token),
      data: { title: msg.title, body: msg.body, link: msg.link, tag: msg.tag, urgent: msg.urgent ? '1' : '0' },
      webpush: { headers: { Urgency: msg.urgent ? 'high' : 'normal', TTL: '86400' } },
    });
    const dead: Promise<unknown>[] = [];
    res.responses.forEach((r, j) => {
      const code = r.error?.code ?? '';
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token' || code === 'messaging/invalid-argument') {
        const t = batch[j];
        dead.push(db.collection('users').doc(t.uid).collection('tokens').doc(t.token).delete());
      }
    });
    await Promise.all(dead);
  }
}

async function nameOf(uid: string): Promise<string> {
  const snap = await db.collection('users').doc(uid).get();
  const n = snap.get('preferredName');
  return typeof n === 'string' && n ? n : 'Someone';
}

function clip(text: string, max = 120): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/* Push: new message */
export const onMessageCreated = onDocumentCreated('conversations/{cid}/messages/{mid}', async (event) => {
  const msg = event.data?.data();
  if (!msg || msg.kind === 'system') return;
  const cid = event.params.cid;
  const conv = (await db.collection('conversations').doc(cid).get()).data();
  if (!conv) return;
  const sender: string = msg.senderId;
  const recipients = ((conv.members as string[]) ?? []).filter((u) => u !== sender);
  const senderName = await nameOf(sender);
  const body = msg.kind === 'image' ? (msg.text ? `Photo: ${clip(msg.text)}` : 'Sent a photo') : msg.kind === 'voice' ? 'Sent a voice note' : clip(String(msg.text ?? ''));
  const isGroup = conv.type === 'group';
  await push(recipients, {
    title: isGroup ? `${senderName} · ${conv.name}` : senderName,
    body,
    link: `/chats/${cid}`,
    tag: `chat-${cid}`,
  });
});

/* Push: new post */
export const onPostCreated = onDocumentCreated('posts/{postId}', async (event) => {
  const post = event.data?.data();
  if (!post) return;
  const author: string = post.authorId;
  const users = await db.collection('users').where('status', '==', 'active').select().get();
  const recipients = users.docs.map((d) => d.id).filter((u) => u !== author);
  const authorName = await nameOf(author);
  const type = String(post.type ?? 'info');
  const text = clip(String(post.text ?? '')) || (Array.isArray(post.images) && post.images.length ? 'Shared a photo' : post.voice ? 'Shared a voice note' : 'New post');
  await push(recipients, {
    title: type === 'info' ? authorName : `${TYPE_LABEL[type] ?? 'Post'} · ${authorName}`,
    body: text,
    link: `/post/${event.params.postId}`,
    tag: `post-${event.params.postId}`,
    urgent: type === 'urgent',
  });
});

/* Counters: seen */
export const onSeenCreated = onDocumentCreated('posts/{postId}/seen/{uid}', async (event) => {
  const postRef = db.collection('posts').doc(event.params.postId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(postRef);
    if (!snap.exists) return;
    if (snap.get('authorId') === event.params.uid) return;
    const preview: string[] = Array.isArray(snap.get('seenPreview')) ? snap.get('seenPreview') : [];
    const update: Record<string, unknown> = { seenCount: FieldValue.increment(1) };
    if (preview.length < 3 && !preview.includes(event.params.uid)) update.seenPreview = [...preview, event.params.uid];
    tx.update(postRef, update);
  });
});

/* Counters: reactions */
export const onReactionWritten = onDocumentWritten('posts/{postId}/reactions/{uid}', async (event) => {
  const before = event.data?.before.exists ? String(event.data.before.get('kind')) : null;
  const after = event.data?.after.exists ? String(event.data.after.get('kind')) : null;
  if (before === after) return;
  const update: Record<string, unknown> = {};
  if (before && REACTIONS.includes(before)) update[`reactionCounts.${before}`] = FieldValue.increment(-1);
  if (after && REACTIONS.includes(after)) update[`reactionCounts.${after}`] = FieldValue.increment(1);
  if (Object.keys(update).length === 0) return;
  try {
    await db.collection('posts').doc(event.params.postId).update(update);
  } catch (err) {
    logger.info('Post gone, reaction ignored', { postId: event.params.postId, err: String(err) });
  }
});

/* Counters: comments, plus a push to the post author */
export const onCommentCreated = onDocumentCreated('posts/{postId}/comments/{commentId}', async (event) => {
  const c = event.data?.data();
  const postRef = db.collection('posts').doc(event.params.postId);
  const post = await postRef.get();
  if (!post.exists || !c) return;
  await postRef.update({ commentCount: FieldValue.increment(1) });
  const author = String(post.get('authorId'));
  if (author && author !== c.authorId) {
    await push([author], {
      title: `${await nameOf(String(c.authorId))} commented`,
      body: clip(String(c.text ?? '')),
      link: `/post/${event.params.postId}`,
      tag: `comments-${event.params.postId}`,
    });
  }
});

export const onCommentDeleted = onDocumentDeleted('posts/{postId}/comments/{commentId}', async (event) => {
  try {
    await db.collection('posts').doc(event.params.postId).update({ commentCount: FieldValue.increment(-1) });
  } catch {
    // post already deleted
  }
});

/* Clean-up when a post is deleted: remove its seen, reactions and comments. */
export const onPostDeleted = onDocumentDeleted('posts/{postId}', async (event) => {
  const ref = db.collection('posts').doc(event.params.postId);
  for (const sub of ['seen', 'reactions', 'comments']) {
    await db.recursiveDelete(ref.collection(sub));
  }
});


async function deleteFile(path: unknown): Promise<void> {
  if (typeof path !== 'string' || !path) return;
  await getStorage().bucket().file(path).delete({ ignoreNotFound: true }).catch(() => undefined);
}

/* Albums: counters, cover and previews */
export const onAlbumPhotoCreated = onDocumentCreated('albums/{albumId}/photos/{photoId}', async (event) => {
  const photo = event.data?.data();
  if (!photo) return;
  const ref = db.collection('albums').doc(event.params.albumId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const previews: unknown[] = Array.isArray(snap.get('previews')) ? snap.get('previews') : [];
    const contributors: string[] = Array.isArray(snap.get('contributorIds')) ? snap.get('contributorIds') : [];
    const uploader = String(photo.uploadedBy);
    const nextContributors = contributors.includes(uploader) ? contributors : [...contributors, uploader];
    tx.update(ref, {
      photoCount: FieldValue.increment(1),
      previews: [photo.image, ...previews].slice(0, 3),
      cover: snap.get('cover') ?? photo.image,
      contributorIds: nextContributors,
      contributorCount: nextContributors.length,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
});

export const onAlbumPhotoDeleted = onDocumentDeleted('albums/{albumId}/photos/{photoId}', async (event) => {
  const photo = event.data?.data();
  await deleteFile(photo?.image?.path);
  const ref = db.collection('albums').doc(event.params.albumId);
  const snap = await ref.get();
  if (!snap.exists) return;
  const latest = await ref.collection('photos').orderBy('createdAt', 'desc').limit(3).get();
  const previews = latest.docs.map((d) => d.get('image'));
  await ref.update({
    photoCount: FieldValue.increment(-1),
    previews,
    cover: previews[previews.length - 1] ?? null,
  });
});

export const onAlbumDeleted = onDocumentDeleted('albums/{albumId}', async (event) => {
  const ref = db.collection('albums').doc(event.params.albumId);
  const photos = await ref.collection('photos').get();
  await Promise.all(photos.docs.map((d) => deleteFile(d.get('image')?.path)));
  await db.recursiveDelete(ref.collection('photos'));
});

/* Ideas: votes and comments */
export const onIdeaVoteWritten = onDocumentWritten('ideas/{ideaId}/votes/{uid}', async (event) => {
  const before = event.data?.before.exists ? Number(event.data.before.get('value')) : 0;
  const after = event.data?.after.exists ? Number(event.data.after.get('value')) : 0;
  if (before === after) return;
  const update: Record<string, unknown> = { score: FieldValue.increment(after - before) };
  const up = (after === 1 ? 1 : 0) - (before === 1 ? 1 : 0);
  const down = (after === -1 ? 1 : 0) - (before === -1 ? 1 : 0);
  if (up) update.up = FieldValue.increment(up);
  if (down) update.down = FieldValue.increment(down);
  try {
    await db.collection('ideas').doc(event.params.ideaId).update(update);
  } catch {
    // idea deleted
  }
});

export const onIdeaCommentCreated = onDocumentCreated('ideas/{ideaId}/comments/{commentId}', async (event) => {
  const c = event.data?.data();
  const ref = db.collection('ideas').doc(event.params.ideaId);
  const idea = await ref.get();
  if (!idea.exists || !c) return;
  await ref.update({ commentCount: FieldValue.increment(1) });
  const author = String(idea.get('authorId'));
  if (author && author !== c.authorId) {
    await push([author], {
      title: `${await nameOf(String(c.authorId))} commented on your idea`,
      body: clip(String(c.text ?? '')),
      link: `/ideas/${event.params.ideaId}`,
      tag: `idea-${event.params.ideaId}`,
    });
  }
});

export const onIdeaCommentDeleted = onDocumentDeleted('ideas/{ideaId}/comments/{commentId}', async (event) => {
  try {
    await db.collection('ideas').doc(event.params.ideaId).update({ commentCount: FieldValue.increment(-1) });
  } catch {
    // idea deleted
  }
});

export const onIdeaDeleted = onDocumentDeleted('ideas/{ideaId}', async (event) => {
  const ref = db.collection('ideas').doc(event.params.ideaId);
  await db.recursiveDelete(ref.collection('votes'));
  await db.recursiveDelete(ref.collection('comments'));
});

/* Stories: views and clean-up after 24 hours */
export const onStoryViewCreated = onDocumentCreated('stories/{storyId}/views/{uid}', async (event) => {
  try {
    await db.collection('stories').doc(event.params.storyId).update({ viewCount: FieldValue.increment(1) });
  } catch {
    // story gone
  }
});

export const onStoryDeleted = onDocumentDeleted('stories/{storyId}', async (event) => {
  await deleteFile(event.data?.get('image')?.path);
  await db.recursiveDelete(db.collection('stories').doc(event.params.storyId).collection('views'));
});

export const cleanupStories = onSchedule({ schedule: 'every 60 minutes', timeZone: 'Indian/Antananarivo' }, async () => {
  const expired = await db.collection('stories').where('expiresAt', '<=', Date.now()).limit(400).get();
  await Promise.all(expired.docs.map((d) => d.ref.delete()));
  logger.info('Expired stories removed', { count: expired.size });
});

/* Games: invites and fun points */
const POINTS: Record<string, number> = { chess: 30, morpion: 10, lotoQuine: 10, lotoCarton: 30, chessDraw: 10 };

function monthKey(d = new Date()): string {
  const local = new Date(d.getTime() + 3 * 3600 * 1000); // Madagascar time
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, '0')}`;
}

async function award(uid: string, points: number, win: boolean): Promise<void> {
  if (!uid || points <= 0) return;
  await db
    .collection('scores')
    .doc(monthKey())
    .collection('players')
    .doc(uid)
    .set({ points: FieldValue.increment(points), wins: FieldValue.increment(win ? 1 : 0), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

const GAME_LABEL: Record<string, string> = { chess: 'chess', loto: 'loto', morpion: 'morpion' };

export const onGameCreated = onDocumentCreated('games/{gameId}', async (event) => {
  const g = event.data?.data();
  if (!g) return;
  const invited: string[] = Array.isArray(g.invited) ? g.invited : [];
  if (invited.length === 0) return;
  await push(invited, {
    title: `${await nameOf(String(g.hostId))} invites you to play`,
    body: `Join the ${GAME_LABEL[g.type] ?? 'game'} game now`,
    link: `/games/${event.params.gameId}`,
    tag: `game-${event.params.gameId}`,
  });
});

export const onGameUpdated = onDocumentUpdated('games/{gameId}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;

  const oldInvited = new Set<string>(Array.isArray(before.invited) ? before.invited : []);
  const fresh = (Array.isArray(after.invited) ? (after.invited as string[]) : []).filter((u) => !oldInvited.has(u));
  if (fresh.length && after.status === 'waiting') {
    await push(fresh, {
      title: 'You are invited to play',
      body: `Join the ${GAME_LABEL[after.type] ?? 'game'} game now`,
      link: `/games/${event.params.gameId}`,
      tag: `game-${event.params.gameId}`,
    });
  }

  // Quine in loto is awarded as soon as it happens.
  if (after.type === 'loto' && !before.state?.quine && after.state?.quine) {
    await award(String(after.state.quine), POINTS.lotoQuine, false);
  }

  if (before.status === 'finished' || after.status !== 'finished') return;
  const winners: string[] = Array.isArray(after.winners) ? after.winners : [];
  const players: string[] = Array.isArray(after.players) ? after.players : [];
  if (after.type === 'chess') {
    if (winners.length === 0 && after.result !== 'Cancelled by the host' && players.length === 2) {
      await Promise.all(players.map((u) => award(u, POINTS.chessDraw, false)));
    } else if (winners[0]) await award(winners[0], POINTS.chess, true);
  } else if (after.type === 'morpion' && winners[0]) {
    await award(winners[0], POINTS.morpion, true);
  } else if (after.type === 'loto' && after.state?.carton) {
    await award(String(after.state.carton), POINTS.lotoCarton, true);
  }
});
