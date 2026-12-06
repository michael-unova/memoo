import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onDocumentCreated, onDocumentDeleted, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { logger } from 'firebase-functions';

// Keep this region the same as your Firestore database location.
// Small team app: light machines and few instances keep us far below the project's CPU quota.
setGlobalOptions({ region: 'europe-west1', maxInstances: 3, cpu: 'gcf_gen1', memory: '256MiB' });

initializeApp();
export const db = getFirestore();

/** Named reactions, or "x" + hex code points for any other emoji (same pattern as the rules). */
const REACTION_RX = /^(like|love|haha|wow|sad|thanks|fire|party|strong|x[0-9a-f]{2,6}(_[0-9a-f]{2,6}){0,9})$/;
const TYPE_LABEL: Record<string, string> = { info: 'Info', event: 'Event', dresscode: 'Dress code', urgent: 'URGENT' };

interface PushMessage {
  title: string;
  body: string;
  link: string;
  tag: string;
  urgent?: boolean;
  /** Extra data for the web service worker (reminder actions). */
  extra?: Record<string, string>;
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

export async function push(uids: string[], msg: PushMessage): Promise<void> {
  if (uids.length === 0) return;
  const all = await tokensFor(uids);
  const data: Record<string, string> = { title: msg.title, body: msg.body, link: msg.link, tag: msg.tag, urgent: msg.urgent ? '1' : '0', ...(msg.extra ?? {}) };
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
type NoteType = 'post' | 'urgent' | 'mention' | 'reaction' | 'comment' | 'game' | 'album' | 'idea' | 'reminder' | 'note' | 'trip' | 'money' | 'champion' | 'secret' | 'clock';

interface Note {
  type: NoteType;
  actorId: string;
  text: string;
  link: string;
  image?: string | null;
}

/** Writes one notification per person. With an id, it replaces the previous one (to group reactions). */
export async function notify(uids: string[], note: Note, id?: string): Promise<void> {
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

const NAMED_EMOJI: Record<string, string> = { like: '\u{1F44D}', love: '❤️', haha: '\u{1F602}', wow: '\u{1F62E}', sad: '\u{1F622}', thanks: '\u{1F64F}', fire: '\u{1F525}', party: '\u{1F389}', strong: '\u{1F4AA}' };
function emojiOf(k: string): string {
  if (NAMED_EMOJI[k]) return NAMED_EMOJI[k];
  if (!REACTION_RX.test(k) || !k.startsWith('x')) return '';
  try {
    return String.fromCodePoint(...k.slice(1).split('_').map((h) => parseInt(h, 16)));
  } catch {
    return '';
  }
}

export async function nameOf(uid: string): Promise<string> {
  const snap = await db.collection('users').doc(uid).get();
  const n = snap.get('preferredName');
  return typeof n === 'string' && n ? n : 'Someone';
}

export function clip(text: string, max = 120): string {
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
    ? `Reacted ${emojiOf(story.reaction)} to your story`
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
  if (before && REACTION_RX.test(before)) update[`reactionCounts.${before}`] = FieldValue.increment(-1);
  if (after && REACTION_RX.test(after)) update[`reactionCounts.${after}`] = FieldValue.increment(1);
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
    { type: 'reaction', actorId: event.params.uid, text: `${name}${total > 1 ? ` and ${total - 1} other${total > 2 ? 's' : ''}` : ''} reacted ${emojiOf(after)} to your post`, link: `/post/${event.params.postId}`, image },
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
  await deleteFile(event.data?.get('video')?.path);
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

const GAME_LABEL: Record<string, string> = { chess: 'chess', loto: 'loto', morpion: 'morpion', ludo: 'Ludo', fanorona: 'Fanorona', dominoes: 'dominoes' };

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

  // Between calls: tell the next player it is their turn.
  if (after.status === 'playing' && (after.type === 'ludo' || after.type === 'fanorona' || after.type === 'dominoes') && after.state?.setup?.pace === 'async') {
    const turnOf = (g: FirebaseFirestore.DocumentData): string | null => {
      if (g.status !== 'playing' || !g.state) return null;
      if (g.type === 'ludo' || g.type === 'dominoes') return Array.isArray(g.state.order) ? (g.state.order[Number(g.state.turn) || 0] ?? null) : null;
      return g.state.turn === 'b' ? g.state.b ?? null : g.state.a ?? null;
    };
    const was = turnOf(before);
    const now = turnOf(after);
    if (now && now !== was) {
      await push([now], { title: `Your turn in ${GAME_LABEL[after.type] ?? 'the game'}`, body: 'Make your move when you have a moment', link: `/games/${event.params.gameId}`, tag: `turn-${event.params.gameId}` });
    }
  }

  if (before.status === 'finished' || after.status !== 'finished') return;
  await recordGame(event.params.gameId, after).catch((err) => logger.warn('weekly points failed', { err: String(err) }));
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
export { onSecretUpdated, onSecretCreated, onSecretMessage } from './secret';
export { onShotCreated } from './clock';
import { secretSchedule } from './secret';
import { memooClock } from './clock';

/* ---------- Weekly champions ---------- */

const MG_OFFSET = 3 * 3600 * 1000; // Madagascar time, no daylight saving

export function mgParts(ms = Date.now()): { y: number; m: number; d: number; dow: number; hh: number; mm: number } {
  const t = new Date(ms + MG_OFFSET);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), dow: t.getUTCDay(), hh: t.getUTCHours(), mm: t.getUTCMinutes() };
}

export function isoUTC(y: number, m: number, d: number): string {
  const t = new Date(Date.UTC(y, m, d));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** Sunday that starts the game week, Madagascar time ("2026-11-29"). */
function weekOf(ms = Date.now()): string {
  const p = mgParts(ms);
  return isoUTC(p.y, p.m, p.d - p.dow);
}

export function todayMG(ms = Date.now()): string {
  const p = mgParts(ms);
  return isoUTC(p.y, p.m, p.d);
}

/** Ludo ranking points: 3 for a win (both partners in teams), 1 for second place with 3 or more players. */
function ludoPoints(state: FirebaseFirestore.DocumentData, winners: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  winners.forEach((u) => (out[u] = 3));
  const ranking: string[] = Array.isArray(state.ranking) ? state.ranking : [];
  const order: string[] = Array.isArray(state.order) ? state.order : [];
  const left: string[] = Array.isArray(state.left) ? state.left : [];
  if (!state.teams && order.length >= 3 && ranking[1] && !left.includes(ranking[1]) && !out[ranking[1]]) out[ranking[1]] = 1;
  return out;
}

/** Weekly points for Ludo, Fanorona and chess, plus everyone's game stats. Runs once per finished game. */
async function recordGame(gameId: string, g: FirebaseFirestore.DocumentData): Promise<void> {
  const players: string[] = Array.isArray(g.players) ? g.players : [];
  const winners: string[] = Array.isArray(g.winners) ? g.winners : [];
  if (players.length < 2 || g.result === 'Cancelled by the host') return;
  const marker = db.collection('gameRecords').doc(gameId);
  const created = await marker.create({ at: FieldValue.serverTimestamp() }).then(() => true).catch(() => false);
  if (!created) return;

  let pts: Record<string, number> = {};
  if (g.type === 'ludo') pts = ludoPoints(g.state ?? {}, winners);
  else if (g.type === 'fanorona' || g.type === 'chess' || g.type === 'dominoes') {
    if (winners.length) winners.forEach((u) => (pts[u] = 3));
    else if (g.result === 'draw' || g.result === 'stalemate') players.forEach((u) => (pts[u] = 1));
  }
  const week = weekOf();
  const batch = db.batch();
  if (g.type === 'ludo' || g.type === 'fanorona' || g.type === 'chess' || g.type === 'dominoes') {
    for (const [uid, p] of Object.entries(pts)) {
      batch.set(
        db.collection('weekly').doc(week).collection('players').doc(uid),
        { [g.type]: FieldValue.increment(p), [`${g.type}Wins`]: FieldValue.increment(winners.includes(uid) ? 1 : 0), updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
    }
  }
  await batch.commit();

  // Stats and win streaks need the current values.
  await Promise.all(
    players.map((uid) =>
      db.runTransaction(async (tx) => {
        const ref = db.collection('stats').doc(uid);
        const cur = (await tx.get(ref)).data() ?? {};
        const won = winners.includes(uid);
        const streak = won ? (Number(cur.streak) || 0) + 1 : 0;
        tx.set(
          ref,
          {
            games: FieldValue.increment(1),
            wins: FieldValue.increment(won ? 1 : 0),
            [`played.${g.type}`]: FieldValue.increment(1),
            streak,
            bestStreak: Math.max(Number(cur.bestStreak) || 0, streak),
          },
          { merge: true },
        );
      }),
    ),
  );
}

const CHAMP_GAMES = ['ludo', 'fanorona', 'dominoes', 'chess'] as const;
const CHAMP_TITLE: Record<string, string> = { ludo: 'Ludo champion', fanorona: 'Fanorona master', dominoes: 'Domino master', chess: 'Chess champion' };

/** On Sunday, crown last week's best player of each game. */
async function crownChampions(): Promise<void> {
  const showWeek = weekOf();
  const p = mgParts();
  const lastWeek = isoUTC(Number(showWeek.slice(0, 4)), Number(showWeek.slice(5, 7)) - 1, Number(showWeek.slice(8, 10)) - 7);
  const ref = db.collection('champions').doc('current');
  const cur = (await ref.get()).data();
  if (cur?.week === lastWeek) return;
  if (p.dow !== 0 && cur?.showWeek === showWeek) return;
  const winners: Record<string, { uid: string; points: number; wins: number }> = {};
  for (const game of CHAMP_GAMES) {
    const snap = await db.collection('weekly').doc(lastWeek).collection('players').where(game, '>', 0).orderBy(game, 'desc').limit(10).get();
    const rows = snap.docs.map((d) => ({ uid: d.id, points: Number(d.get(game)) || 0, wins: Number(d.get(`${game}Wins`)) || 0 })).sort((a, b) => b.points - a.points || b.wins - a.wins);
    if (rows[0] && rows[0].wins > 0) winners[game] = rows[0];
  }
  await ref.set({ week: lastWeek, showWeek, winners, congrats: {}, at: FieldValue.serverTimestamp() });
  for (const [game, w] of Object.entries(winners)) {
    await db.collection('stats').doc(w.uid).set({ champion: { [game]: FieldValue.increment(1) } }, { merge: true });
    const text = `You're this week's ${CHAMP_TITLE[game]}! ${w.wins} wins, ${w.points} points. Everyone sees your badge until Saturday.`;
    await notify([w.uid], { type: 'champion', actorId: 'memoo', text, link: '/games/champions' });
    await push([w.uid], { title: `You're this week's ${CHAMP_TITLE[game]}!`, body: 'Your badge now shows next to your name for everyone.', link: '/games/champions', tag: `champ-${game}` });
  }
  logger.info('Champions crowned', { lastWeek, winners: Object.keys(winners) });
}

/* ---------- Reminders ---------- */

let reminderKey: Buffer | null = null;

async function getReminderKey(): Promise<Buffer> {
  if (reminderKey) return reminderKey;
  const ref = db.collection('config').doc('secrets');
  const key = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const existing = snap.get('reminderKey');
    if (typeof existing === 'string' && existing.length >= 32) return existing;
    const fresh = randomBytes(32).toString('hex');
    tx.set(ref, { reminderKey: fresh }, { merge: true });
    return fresh;
  });
  reminderKey = Buffer.from(key, 'hex');
  return reminderKey;
}

function sign(key: Buffer, rid: string, uid: string): string {
  return createHmac('sha256', key).update(`${rid}:${uid}`).digest('hex').slice(0, 32);
}

async function sendReminders(): Promise<void> {
  const now = Date.now();
  const due = await db.collection('reminders').where('sent', '==', false).where('at', '<=', now + 20_000).orderBy('at', 'asc').limit(300).get();
  if (due.empty) return;
  const key = await getReminderKey();
  const project = process.env.GCLOUD_PROJECT ?? process.env.GCP_PROJECT ?? '';
  const actionBase = `https://europe-west1-${project}.cloudfunctions.net/reminderAction`;
  // Mark first so a slow push never sends twice.
  const batch = db.batch();
  due.docs.forEach((d) => batch.update(d.ref, { sent: true, sentAt: FieldValue.serverTimestamp() }));
  await batch.commit();
  for (const d of due.docs) {
    const r = d.data();
    const uid = String(r.uid ?? '');
    if (!uid) continue;
    // Old ones (the phone was off for hours) are dropped instead of ringing late.
    if (Number(r.at) < now - 6 * 3600_000) continue;
    const auto = r.kind === 'shift' || r.kind === 'evening';
    const link = auto ? '/' : `/space?tab=reminders&r=${d.id}`;
    const extra: Record<string, string> = auto ? {} : { rid: d.id, actionUrl: `${actionBase}?r=${d.id}&u=${uid}&s=${sign(key, d.id, uid)}` };
    await push([uid], { title: String(r.text ?? 'Reminder'), body: String(r.body ?? ''), link, tag: `rem-${d.id}`, extra }).catch((err) => logger.warn('reminder push failed', { err: String(err) }));
    if (!auto) await notify([uid], { type: 'reminder', actorId: 'memoo', text: `Reminder: ${String(r.text ?? '')}`, link }, `rem_${d.id}`).catch(() => undefined);
  }
}

/** Done, Snooze or Tomorrow straight from the notification (web), without opening Memoo. */
export const reminderAction = onRequest({ cors: true, invoker: 'public' }, async (req, res) => {
  const rid = String(req.query.r ?? '');
  const uid = String(req.query.u ?? '');
  const sig = String(req.query.s ?? '');
  const action = String(req.query.a ?? '');
  if (!rid || !uid || !sig || !['done', 'snooze', 'tomorrow'].includes(action)) {
    res.status(400).send('bad request');
    return;
  }
  const key = await getReminderKey();
  const want = Buffer.from(sign(key, rid, uid));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) {
    res.status(403).send('forbidden');
    return;
  }
  const ref = db.collection('reminders').doc(rid);
  const snap = await ref.get();
  const r = snap.data();
  if (!r || r.uid !== uid) {
    res.status(200).send('gone');
    return;
  }
  if (action === 'done') {
    const ref2 = String(r.ref ?? '');
    if (r.kind === 'task' && ref2.startsWith('task_')) {
      await finishTask(uid, ref2.slice(5)).catch((err) => logger.warn('task done failed', { err: String(err) }));
    }
    await ref.delete();
  } else {
    let at = Number(r.at) || Date.now();
    if (action === 'snooze') at = Date.now() + 10 * 60_000;
    else while (at <= Date.now()) at += 86_400_000;
    await ref.update({ at, sent: false });
  }
  res.status(200).send('ok');
});

/** Ticks a task from a notification; a repeating task moves to its next date. */
async function finishTask(uid: string, taskId: string): Promise<void> {
  const ref = db.collection('users').doc(uid).collection('tasks').doc(taskId);
  const t = (await ref.get()).data();
  if (!t || t.done) return;
  const repeat = String(t.repeat ?? 'none');
  if (repeat !== 'none' && typeof t.due === 'string') {
    const today = todayMG();
    let next = t.due as string;
    const step = () => {
      const [y, m, d] = next.split('-').map(Number);
      if (repeat === 'daily') next = isoUTC(y, m - 1, d + 1);
      else if (repeat === 'weekly') next = isoUTC(y, m - 1, d + 7);
      else {
        const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        next = isoUTC(y, m, Math.min(d, last));
      }
    };
    step();
    for (let i = 0; i < 400 && next < today; i++) step();
    await ref.update({ due: next });
    return;
  }
  await ref.update({ done: true, doneAt: FieldValue.serverTimestamp() });
}

/* ---------- Recurring money ---------- */

function nextOccurrence(r: FirebaseFirestore.DocumentData, from: string): string | null {
  const [y0, m0, d0] = (String(r.start) > from ? String(r.start) : from).split('-').map(Number);
  for (let i = 0; i < 800; i++) {
    const t = new Date(Date.UTC(y0, m0 - 1, d0 + i));
    const y = t.getUTCFullYear();
    const m = t.getUTCMonth();
    const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const day = Math.min(Number(r.day) || 1, days);
    let hit = false;
    if (r.freq === 'daily') hit = true;
    else if (r.freq === 'weekly') hit = t.getUTCDay() === (Number(r.weekday) || 0);
    else if (r.freq === 'monthly') hit = t.getUTCDate() === day;
    else hit = m === (Number(r.month) || 1) - 1 && t.getUTCDate() === day;
    if (hit) {
      const iso = isoUTC(y, m, t.getUTCDate());
      return r.end && iso > r.end ? null : iso;
    }
  }
  return null;
}

function arText(n: number): string {
  return `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} Ar`;
}

async function processRecurring(): Promise<void> {
  const today = todayMG();
  const due = await db.collectionGroup('recurring').where('active', '==', true).where('next', '<=', today).limit(200).get();
  for (const d of due.docs) {
    const uid = d.ref.parent.parent?.id;
    if (!uid) continue;
    let r = d.data();
    let next: string | null = String(r.next);
    let added = 0;
    let lastAdded: string | null = (r.lastAdded as string | null) ?? null;
    const batch = db.batch();
    while (next && next <= today && added < 40) {
      if (next !== lastAdded) {
        batch.set(db.collection('users').doc(uid).collection('txns').doc(), {
          type: r.type === 'in' ? 'in' : 'out',
          amount: Number(r.amount) || 0,
          cat: String(r.cat ?? 'other'),
          name: String(r.name ?? ''),
          note: '',
          date: next,
          month: next.slice(0, 7),
          receipt: null,
          recurringId: d.id,
          createdAt: FieldValue.serverTimestamp(),
        });
        added++;
        lastAdded = next;
      }
      const [y, m, dd] = next.split('-').map(Number);
      next = nextOccurrence(r, isoUTC(y, m - 1, dd + 1));
    }
    batch.update(d.ref, { next, lastAdded, active: next != null });
    await batch.commit();
    r = { ...r, lastAdded };
    if (added && lastAdded === today) {
      const sign = r.type === 'in' ? '+' : '-';
      await push([uid], { title: `${String(r.name)} added`, body: `${sign}${arText(Number(r.amount) || 0)} in My balance`, link: '/space?tab=balance', tag: `rec-${d.id}` }).catch(() => undefined);
    }
  }
}

/** One light job every minute: reminders now, recurring money every 10 minutes, champions on Sundays. */
export const everyMinute = onSchedule({ schedule: 'every 1 minutes', timeZone: 'Indian/Antananarivo', retryCount: 0 }, async () => {
  await sendReminders().catch((err) => logger.error('reminders failed', { err: String(err) }));
  const p = mgParts();
  if (p.mm % 10 === 0) await processRecurring().catch((err) => logger.error('recurring failed', { err: String(err) }));
  if (p.dow === 0 && p.mm % 10 === 5) await crownChampions().catch((err) => logger.error('champions failed', { err: String(err) }));
  await memooClock().catch((err) => logger.error('memoo o\'clock failed', { err: String(err) }));
  if (p.mm % 5 === 0) await secretSchedule().catch((err) => logger.error('secret friend schedule failed', { err: String(err) }));
});

/* ---------- Shared notes ---------- */

export const onNoteWritten = onDocumentWritten('notes/{noteId}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!after) return;
  const had = new Set<string>(Array.isArray(before?.members) ? before!.members : []);
  const owner = String(after.ownerId ?? '');
  const fresh = (Array.isArray(after.members) ? (after.members as string[]) : []).filter((u) => u !== owner && !had.has(u));
  if (fresh.length === 0) return;
  const who = await nameOf(owner);
  const title = clip(String(after.title || after.text || 'a note'), 60);
  const link = `/space/note/${event.params.noteId}`;
  await notify(fresh, { type: 'note', actorId: owner, text: `${who} shared a note with you: ${title}`, link }, `note_${event.params.noteId}`);
  await push(fresh, { title: `${who} shared a note with you`, body: title, link, tag: `note-${event.params.noteId}` });
});

export const onNoteDeleted = onDocumentDeleted('notes/{noteId}', async (event) => {
  const n = event.data?.data();
  const photos = Array.isArray(n?.photos) ? (n!.photos as { path?: string }[]) : [];
  const bucket = getStorage().bucket();
  await Promise.all(photos.map((p) => (p.path ? bucket.file(p.path).delete().catch(() => undefined) : undefined)));
  const rems = await db.collection('reminders').where('ref', '==', `note_${event.params.noteId}`).limit(50).get();
  await Promise.all(rems.docs.map((d) => d.ref.delete()));
});

/* ---------- Group trips ---------- */

function tripBalances(t: FirebaseFirestore.DocumentData, expenses: FirebaseFirestore.DocumentData[]): Record<string, number> {
  const members: string[] = Array.isArray(t.members) ? t.members : [];
  const per = Number(t.perPerson) || 0;
  const payments = (t.payments ?? {}) as Record<string, { status?: string }>;
  let spent = 0;
  const owed: Record<string, number> = {};
  for (const e of expenses) {
    const a = Number(e.amount) || 0;
    spent += a;
    if (e.paidBy && e.paidBy !== 'pot') owed[e.paidBy] = (owed[e.paidBy] ?? 0) + a;
  }
  const share = members.length ? spent / members.length : 0;
  const out: Record<string, number> = {};
  for (const u of members) out[u] = Math.floor((payments[u]?.status === 'paid' ? per : 0) + (owed[u] ?? 0) - share);
  return out;
}

export const onTripCreated = onDocumentCreated('trips/{tripId}', async (event) => {
  const t = event.data?.data();
  if (!t) return;
  const org = String(t.organiserId);
  const others = (t.members as string[]).filter((u) => u !== org);
  const who = await nameOf(org);
  const link = `/trips/${event.params.tripId}`;
  await notify(others, { type: 'trip', actorId: org, text: `${who} added you to ${t.name}. Your share: ${arText(Number(t.perPerson) || 0)}.`, link }, `trip_${event.params.tripId}`);
  await push(others, { title: `${who} added you to ${t.name}`, body: `Your share is ${arText(Number(t.perPerson) || 0)}. Tap to see the trip.`, link, tag: `trip-${event.params.tripId}` });
});

export const onTripUpdated = onDocumentUpdated('trips/{tripId}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  const id = event.params.tripId;
  const link = `/trips/${id}`;
  const org = String(after.organiserId);
  const name = String(after.name);

  const oldMembers = new Set<string>(before.members ?? []);
  const added = ((after.members ?? []) as string[]).filter((u) => !oldMembers.has(u) && u !== org);
  if (added.length) {
    const who = await nameOf(org);
    await notify(added, { type: 'trip', actorId: org, text: `${who} added you to ${name}. Your share: ${arText(Number(after.perPerson) || 0)}.`, link }, `trip_${id}`);
    await push(added, { title: `${who} added you to ${name}`, body: `Your share is ${arText(Number(after.perPerson) || 0)}.`, link, tag: `trip-${id}` });
  }

  const bp = (before.payments ?? {}) as Record<string, { status?: string; method?: string }>;
  const ap = (after.payments ?? {}) as Record<string, { status?: string; method?: string }>;
  for (const [u, p] of Object.entries(ap)) {
    const was = bp[u]?.status;
    if (p.status === 'claimed' && was !== 'claimed' && u !== org) {
      const who = await nameOf(u);
      await notify([org], { type: 'trip', actorId: u, text: `${who} says they paid for ${name} (${p.method ?? ''}). Confirm when the money arrives.`, link: `${link}/paid` });
      await push([org], { title: `${who} paid for ${name}`, body: `By ${p.method ?? 'mobile money'}. Tap to confirm.`, link: `${link}/paid`, tag: `trip-pay-${id}-${u}` });
    }
    if (p.status === 'paid' && was !== 'paid' && u !== org) {
      await notify([u], { type: 'trip', actorId: org, text: `${await nameOf(org)} confirmed your payment for ${name}. Thank you!`, link });
    }
  }

  if (before.status !== 'closed' && after.status === 'closed') {
    const exp = await db.collection('trips').doc(id).collection('expenses').get();
    const bal = tripBalances(after, exp.docs.map((d) => d.data()));
    for (const u of (after.members ?? []) as string[]) {
      const v = bal[u] ?? 0;
      const body = v > 0 ? `You get ${arText(v)} back.` : v < 0 ? `You still owe ${arText(-v)}.` : 'You are all even.';
      await notify([u], { type: 'trip', actorId: org, text: `${name} is finished. ${body}`, link }, `trip_end_${id}`).catch(() => undefined);
      if (u !== org) await push([u], { title: `${name} is finished`, body, link, tag: `trip-${id}` }).catch(() => undefined);
    }
  }
});

export const onTripExpenseWritten = onDocumentWritten('trips/{tripId}/expenses/{expenseId}', async (event) => {
  const tripRef = db.collection('trips').doc(event.params.tripId);
  const trip = await tripRef.get();
  if (!trip.exists) return;
  const exp = await tripRef.collection('expenses').get();
  const spent = exp.docs.reduce((s, d) => s + (Number(d.get('amount')) || 0), 0);
  await tripRef.update({ spent });
  const removed = event.data?.before.data();
  if (removed && !event.data?.after.exists && removed.receipt?.path) await getStorage().bucket().file(String(removed.receipt.path)).delete().catch(() => undefined);
});

export const onTripNudge = onDocumentCreated('trips/{tripId}/nudges/{nudgeId}', async (event) => {
  const n = event.data?.data();
  if (!n) return;
  const t = (await db.collection('trips').doc(event.params.tripId).get()).data();
  if (!t || t.organiserId !== n.by) return;
  const payments = (t.payments ?? {}) as Record<string, { status?: string }>;
  const to = ((n.to ?? []) as string[]).filter((u) => (t.members as string[]).includes(u) && payments[u]?.status !== 'paid');
  const who = await nameOf(String(t.organiserId));
  const link = `/trips/${event.params.tripId}`;
  await push(to, { title: `Reminder: ${t.name}`, body: `Please pay your share of ${arText(Number(t.perPerson) || 0)} to ${who}.`, link, tag: `trip-nudge-${event.params.tripId}` });
  await notify(to, { type: 'trip', actorId: String(t.organiserId), text: `${who} reminds you to pay ${arText(Number(t.perPerson) || 0)} for ${t.name}.`, link }, `trip_nudge_${event.params.tripId}`);
  await event.data?.ref.delete();
});

export const onTripDeleted = onDocumentDeleted('trips/{tripId}', async (event) => {
  const ref = db.collection('trips').doc(event.params.tripId);
  const exp = await ref.collection('expenses').get();
  const bucket = getStorage().bucket();
  await Promise.all(exp.docs.map((d) => (d.get('receipt')?.path ? bucket.file(String(d.get('receipt').path)).delete().catch(() => undefined) : undefined)));
  await db.recursiveDelete(ref);
});
