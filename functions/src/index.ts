import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onDocumentCreated, onDocumentDeleted, onDocumentWritten } from 'firebase-functions/v2/firestore';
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
