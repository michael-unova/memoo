import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onDocumentCreated, onDocumentDeleted, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';

// Keep this region the same as your Firestore database location.
// Small team app: light machines and few instances keep us far below the project's CPU quota.
setGlobalOptions({ region: 'europe-west1', maxInstances: 3, cpu: 'gcf_gen1', memory: '256MiB' });

initializeApp();
const db = getFirestore();

const REACTIONS = ['like', 'love', 'haha', 'wow', 'sad', 'thanks'];
const TYPE_LABEL: Record<string, string> = { info: 'Info', event: 'Event', dresscode: 'Dress code', urgent: 'URGENT' };

interface PushMessage {
  title: string;
  body: string;
  link: string;
  tag: string;
  urgent?: boolean;
}

async function tokensFor(uids: string[]): Promise<{ token: string; uid: string; app: boolean }[]> {
  const out: { token: string; uid: string; app: boolean }[] = [];
  for (let i = 0; i < uids.length; i += 20) {
    const chunk = uids.slice(i, i + 20);
    const snaps = await Promise.all(chunk.map((uid) => db.collection('users').doc(uid).collection('tokens').get()));
    snaps.forEach((s, j) => s.docs.forEach((d) => out.push({ token: d.id, uid: chunk[j], app: d.get('platform') === 'android-app' })));
  }
  return out;
}

async function push(uids: string[], msg: PushMessage): Promise<void> {
  if (uids.length === 0) return;
  const all = await tokensFor(uids);
  const data = { title: msg.title, body: msg.body, link: msg.link, tag: msg.tag, urgent: msg.urgent ? '1' : '0' };
  // Browsers get data only (the service worker draws the notification); the Android app gets a real notification.
  for (const group of [all.filter((t) => !t.app), all.filter((t) => t.app)]) {
  for (let i = 0; i < group.length; i += 500) {
    const batch = group.slice(i, i + 500);
    const isApp = batch[0]?.app === true;
    const res = await getMessaging().sendEachForMulticast(
      isApp
        ? {
            tokens: batch.map((t) => t.token),
            data,
            notification: { title: msg.title, body: msg.body },
            android: {
              priority: 'high',
              ttl: 86400 * 1000,
              notification: { channelId: msg.urgent ? 'urgent' : 'memoo', tag: msg.tag, icon: 'ic_stat_memoo', color: '#0E7C66', defaultSound: true, notificationCount: 1 },
            },
          }
        : {
            tokens: batch.map((t) => t.token),
            data,
            webpush: { headers: { Urgency: msg.urgent ? 'high' : 'normal', TTL: '86400' } },
          },
    );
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
}


/* In-app notifications (the bell), written next to each push */
type NoteType = 'post' | 'urgent' | 'mention' | 'reaction' | 'comment' | 'game' | 'album' | 'idea';

interface Note {
  type: NoteType;
  actorId: string;
  text: string;
  link: string;
  image?: string | null;
}

/** Writes one notification per person. With an id, it replaces the previous one (to group reactions). */
async function notify(uids: string[], note: Note, id?: string): Promise<void> {
  const targets = Array.from(new Set(uids.filter((u) => u && u !== note.actorId)));
  for (let i = 0; i < targets.length; i += 400) {
    const batch = db.batch();
    for (const uid of targets.slice(i, i + 400)) {
      const col = db.collection('users').doc(uid).collection('notifications');
      const ref = id ? col.doc(id) : col.doc();
      batch.set(ref, { ...note, image: note.image ?? null, read: false, createdAt: FieldValue.serverTimestamp() });
    }
    await batch.commit();
  }
}

/** uids of the people mentioned with @nickname in a text. */
async function mentioned(text: string): Promise<string[]> {
  const handles = Array.from(new Set((text.match(/@([a-z0-9._]{3,20})/gi) ?? []).map((h) => h.slice(1).toLowerCase())));
  if (handles.length === 0) return [];
  const snaps = await Promise.all(handles.slice(0, 20).map((h) => db.collection('handles').doc(h).get()));
  return snaps.map((s) => s.get('uid')).filter((u): u is string => typeof u === 'string');
}

const EMOJI: Record<string, string> = { like: '\u{1F44D}', love: '❤️', haha: '\u{1F602}', wow: '\u{1F62E}', sad: '\u{1F622}', thanks: '\u{1F64F}' };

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
  const story = msg.story as { reaction?: string | null } | undefined;
  const body = story?.reaction
    ? `Reacted ${EMOJI[story.reaction] ?? ''} to your story`
    : story
      ? `Replied to your story: ${clip(String(msg.text ?? ''))}`
      : msg.kind === 'image'
        ? msg.text
          ? `Photo: ${clip(msg.text)}`
          : 'Sent a photo'
        : msg.kind === 'voice'
          ? 'Sent a voice note'
          : clip(String(msg.text ?? ''));
  const isGroup = conv.type === 'group';
  // Count new messages for each recipient (they reset their own count to 0 when they read the chat).
  if (recipients.length) {
    const inc: Record<string, FieldValue> = {};
    recipients.forEach((u) => (inc[`unread.${u}`] = FieldValue.increment(1)));
    await db.collection('conversations').doc(cid).update(inc).catch((err) => logger.warn('unread count failed', { cid, err: String(err) }));
  }
  await push(recipients, {
    title: isGroup ? `${senderName} · ${conv.name}` : senderName,
    body,
    link: `/chats/${cid}`,
    tag: `chat-${cid}`,
  });
});

/* New post: push and bell for everyone, a mention for people tagged with @nickname */
export const onPostCreated = onDocumentCreated('posts/{postId}', async (event) => {
  const post = event.data?.data();
  if (!post) return;
  const author: string = post.authorId;
  const users = await db.collection('users').where('status', '==', 'active').select().get();
  const recipients = users.docs.map((d) => d.id).filter((u) => u !== author);
  const authorName = await nameOf(author);
  const type = String(post.type ?? 'info');
  const text = clip(String(post.text ?? '')) || (Array.isArray(post.images) && post.images.length ? 'Shared a photo' : post.voice ? 'Shared a voice note' : 'New post');
  const link = `/post/${event.params.postId}`;
  const image = Array.isArray(post.images) && post.images[0]?.url ? String(post.images[0].url) : null;
  const tagged = new Set(await mentioned(String(post.text ?? '')));
  const others = recipients.filter((u) => !tagged.has(u));
  await notify([...tagged], { type: 'mention', actorId: author, text: `${authorName} mentioned you: ${text}`, link, image }, `post_${event.params.postId}`);
  await notify(others, { type: type === 'urgent' ? 'urgent' : 'post', actorId: author, text: type === 'info' ? `${authorName} posted: ${text}` : `${authorName} posted ${type === 'urgent' ? 'an Urgent' : `a ${TYPE_LABEL[type] ?? 'post'}`}: ${text}`, link, image }, `post_${event.params.postId}`);
  await push(recipients, {
    title: type === 'info' ? authorName : `${TYPE_LABEL[type] ?? 'Post'} · ${authorName}`,
    body: text,
    link,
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

/* Counters: reactions, and one grouped notification for the author */
export const onReactionWritten = onDocumentWritten('posts/{postId}/reactions/{uid}', async (event) => {
  const before = event.data?.before.exists ? String(event.data.before.get('kind')) : null;
  const after = event.data?.after.exists ? String(event.data.after.get('kind')) : null;
  if (before === after) return;
  const update: Record<string, unknown> = {};
  if (before && REACTIONS.includes(before)) update[`reactionCounts.${before}`] = FieldValue.increment(-1);
  if (after && REACTIONS.includes(after)) update[`reactionCounts.${after}`] = FieldValue.increment(1);
  if (Object.keys(update).length === 0) return;
  const ref = db.collection('posts').doc(event.params.postId);
  try {
    await ref.update(update);
  } catch (err) {
    logger.info('Post gone, reaction ignored', { postId: event.params.postId, err: String(err) });
    return;
  }
  if (!after || before) return; // only new reactions notify
  const post = await ref.get();
  const author = String(post.get('authorId') ?? '');
  if (!author || author === event.params.uid) return;
  const counts = (post.get('reactionCounts') ?? {}) as Record<string, number>;
  const total = Object.values(counts).reduce((a, b) => a + (Number(b) || 0), 0);
  const name = await nameOf(event.params.uid);
  const image = Array.isArray(post.get('images')) && post.get('images')[0]?.url ? String(post.get('images')[0].url) : null;
  await notify(
    [author],
    { type: 'reaction', actorId: event.params.uid, text: `${name}${total > 1 ? ` and ${total - 1} other${total > 2 ? 's' : ''}` : ''} reacted ${EMOJI[after] ?? ''} to your post`, link: `/post/${event.params.postId}`, image },
    `reaction_${event.params.postId}`,
  );
});

/* Counters: comments, plus a push and a bell for the post author and anyone @mentioned */
export const onCommentCreated = onDocumentCreated('posts/{postId}/comments/{commentId}', async (event) => {
  const c = event.data?.data();
  const postRef = db.collection('posts').doc(event.params.postId);
  const post = await postRef.get();
  if (!post.exists || !c) return;
  await postRef.update({ commentCount: FieldValue.increment(1) });
  const actor = String(c.authorId);
  const author = String(post.get('authorId'));
  const name = await nameOf(actor);
  const body = clip(String(c.text ?? ''));
  const link = `/post/${event.params.postId}`;
  const parentAuthor = c.parentId ? String((await postRef.collection('comments').doc(String(c.parentId)).get()).get('authorId') ?? '') : '';
  const tagged = (await mentioned(String(c.text ?? ''))).filter((u) => u !== author && u !== parentAuthor);
  if (parentAuthor && parentAuthor !== actor) {
    await notify([parentAuthor], { type: 'comment', actorId: actor, text: `${name} replied to your comment: ${body}`, link });
    await push([parentAuthor], { title: `${name} replied to you`, body, link, tag: `reply-${event.params.commentId}` });
  }
  if (author && author !== actor && author !== parentAuthor) {
    await notify([author], { type: 'comment', actorId: actor, text: `${name} commented: ${body}`, link });
    await push([author], { title: `${name} commented`, body, link, tag: `comments-${event.params.postId}` });
  }
  if (tagged.length) {
    await notify(tagged, { type: 'mention', actorId: actor, text: `${name} mentioned you: ${body}`, link });
    await push(tagged, { title: `${name} mentioned you`, body, link, tag: `mention-${event.params.commentId}` });
  }
});

export const onCommentDeleted = onDocumentDeleted('posts/{postId}/comments/{commentId}', async (event) => {
  const postRef = db.collection('posts').doc(event.params.postId);
  try {
    await postRef.update({ commentCount: FieldValue.increment(-1) });
  } catch {
    return; // post already deleted
  }
  // A deleted comment takes its replies with it.
  const replies = await postRef.collection('comments').where('parentId', '==', event.params.commentId).get();
  await Promise.all(replies.docs.map((r) => r.ref.delete()));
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

export const onAlbumPhotoNotify = onDocumentCreated('albums/{albumId}/photos/{photoId}', async (event) => {
  const photo = event.data?.data();
  if (!photo) return;
  const album = await db.collection('albums').doc(event.params.albumId).get();
  const owner = String(album.get('createdBy') ?? '');
  const uploader = String(photo.uploadedBy ?? '');
  if (!owner || owner === uploader) return;
  await notify(
    [owner],
    { type: 'album', actorId: uploader, text: `${await nameOf(uploader)} added photos to ${album.get('title') ?? 'your album'}`, link: `/albums/${event.params.albumId}`, image: photo.image?.url ?? null },
    `album_${event.params.albumId}_${uploader}`,
  );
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
    await notify([author], { type: 'idea', actorId: String(c.authorId), text: `${await nameOf(String(c.authorId))} commented on your idea: ${clip(String(c.text ?? ''))}`, link: `/ideas/${event.params.ideaId}` });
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
  await notify(invited, { type: 'game', actorId: String(g.hostId), text: `${await nameOf(String(g.hostId))} invited you to play ${GAME_LABEL[g.type] ?? 'a game'}`, link: `/games/${event.params.gameId}` }, `game_${event.params.gameId}`);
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
    await notify(fresh, { type: 'game', actorId: String(after.hostId), text: `${await nameOf(String(after.hostId))} invited you to play ${GAME_LABEL[after.type] ?? 'a game'}`, link: `/games/${event.params.gameId}` }, `game_${event.params.gameId}`);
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

export { adminUser } from './admin';
