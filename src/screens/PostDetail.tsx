import { useEffect, useMemo, useRef, useState } from 'react';
import { useAsk } from '../components/Dialog';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { NameBadges } from '../components/Badges';
import { Icon } from '../components/Icon';
import { PostCard } from '../components/PostCard';
import { BackButton, Empty, Spinner } from '../components/ui';
import { addComment, deleteComment, deletePost, reactToComment, watchComments, watchPost, watchSeen } from '../data/posts';
import { ReactionChips } from '../components/MessageBits';
import { Pop, useHoldReact } from '../components/ReactionBar';
import { reactionEmoji, reactionLabel, reactionWord, type ReactionKind } from '../lib/catalog';
import { errorText } from '../data/util';
import { clock, shortTime } from '../lib/time';
import type { Comment, Post, SeenEntry } from '../data/types';

export function PostDetail() {
  const { id = '' } = useParams();
  const me = useMe();
  const { memberById, members, toast } = useApp();
  const nav = useNavigate();
  const ask = useAsk();
  const [post, setPost] = useState<Post | null | undefined>(undefined);
  const [seen, setSeen] = useState<SeenEntry[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [tab, setTab] = useState<'seen' | 'not'>('seen');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [replying, setReplying] = useState<{ parentId: string; name: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => watchPost(id, setPost, () => setPost(null)), [id]);
  useEffect(() => watchSeen(id, setSeen), [id]);
  useEffect(() => watchComments(id, setComments), [id]);

  const isAuthor = post?.authorId === me.uid;
  const canSeeMissing = isAuthor || me.role === 'admin' || me.role === 'lead';

  const notYet = useMemo(() => {
    if (!post) return [];
    const seenIds = new Set(seen.map((s) => s.uid));
    return members.filter(
      (m) => m.uid !== post.authorId && !seenIds.has(m.uid) && (m.createdAt == null || post.createdAt == null || m.createdAt <= post.createdAt),
    );
  }, [members, seen, post]);

  if (post === undefined) return <Spinner />;
  if (post === null) {
    return (
      <main className="screen no-nav">
        <header className="topbar">
          <BackButton />
          <h1>Post</h1>
        </header>
        <Empty title="This post was deleted" />
      </main>
    );
  }

  const send = async () => {
    if (!text.trim()) return;
    setSending(true);
    try {
      await addComment(post.id, me.uid, text, replying?.parentId ?? null);
      setText('');
      setReplying(null);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setSending(false);
    }
  };

  const remove = async () => {
    if (!(await ask('Delete this post?', 'Delete', 'It disappears for everyone, with its photos, reactions and comments.'))) return;
    try {
      await deletePost(post);
      toast('Post deleted');
      nav('/', { replace: true });
    } catch (e) {
      toast(errorText(e));
    }
  };

  const viewers = seen.filter((s) => s.uid !== post.authorId);

  return (
    <main className="screen">
      <header className="topbar">
        <BackButton />
        <h1>Post</h1>
        {(isAuthor || me.role === 'admin') && (
          <button className="icon-btn" aria-label="Delete post" onClick={remove}>
            <Icon name="trash" size={20} />
          </button>
        )}
      </header>

      <div className="pad stack">
        <PostCard post={post} linkToDetail={false} />

        <section className="card stack" aria-label="Comments">
          <strong>Comments</strong>
          {comments.length === 0 && <span className="small muted">No comments yet.</span>}
          {(() => {
            const ids = new Set(comments.map((c) => c.id));
            const tops = comments.filter((c) => !c.parentId || !ids.has(c.parentId));
            const repliesOf = (id: string) => comments.filter((c) => c.parentId === id);
            const nameOf = (uid: string) => (uid === me.uid ? 'You' : memberById(uid)?.preferredName ?? 'Former member');
            const row = (c: Comment, topId: string, isReply: boolean) => {
              const a = memberById(c.authorId);
              const mine = c.reactions[me.uid] ?? null;
              return (
                <div key={c.id} className="stack" style={{ gap: 4, marginLeft: isReply ? 40 : 0 }}>
                  <div className="row" style={{ alignItems: 'flex-start' }}>
                    <Avatar member={a} size={isReply ? 26 : 32} />
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div style={{ background: 'var(--sand-2)', borderRadius: 14, padding: '8px 12px' }}>
                        <div className="small" style={{ fontWeight: 700 }}>
                          {a?.preferredName ?? 'Former member'} <NameBadges uid={c.authorId} size={13} /> <span className="muted" style={{ fontWeight: 400 }}>{shortTime(c.createdAt)}</span>
                        </div>
                        <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.text}</div>
                      </div>
                      <div className="row" style={{ gap: 4, marginTop: 2, flexWrap: 'wrap' }}>
                        <CommentReact mine={mine} onReact={(k) => reactToComment(post.id, c.id, me.uid, k).catch((e) => toast(errorText(e)))} />
                        <button
                          className="btn btn-ghost"
                          style={{ height: 30, padding: '0 8px', fontSize: 12, borderColor: 'transparent', color: 'var(--ink-soft)', fontWeight: 700 }}
                          onClick={() => {
                            setReplying({ parentId: topId, name: a?.preferredName ?? 'this comment' });
                            if (isReply && a && c.authorId !== me.uid) setText((t) => (t.startsWith(`@${a.nickname} `) ? t : `@${a.nickname} ${t}`));
                            input.current?.focus();
                          }}
                        >
                          Reply
                        </button>
                        <ReactionChips reactions={c.reactions} me={me.uid} names={nameOf} onToggle={(k) => reactToComment(post.id, c.id, me.uid, mine === k ? null : k).catch((e) => toast(errorText(e)))} />
                      </div>
                    </div>
                    {(c.authorId === me.uid || me.role === 'admin') && (
                      <button
                        className="icon-btn plain"
                        style={{ width: 32, height: 32 }}
                        aria-label="Delete comment"
                        onClick={async () => {
                          const n = isReply ? 0 : repliesOf(c.id).length;
                          if (!(await ask('Delete this comment?', 'Delete', n ? `Its ${n} repl${n > 1 ? 'ies' : 'y'} will be deleted too.` : undefined))) return;
                          deleteComment(post.id, c.id).catch((e) => toast(errorText(e)));
                        }}
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    )}
                  </div>
                </div>
              );
            };
            return tops.map((c) => (
              <div key={c.id} className="stack" style={{ gap: 6 }}>
                {row(c, c.id, false)}
                {repliesOf(c.id).map((r) => row(r, c.id, true))}
              </div>
            ));
          })()}
          {replying && (
            <div className="row small" style={{ gap: 6, color: 'var(--ink-soft)' }}>
              <Icon name="reply" size={14} />
              <span className="grow">
                Replying to <b>{replying.name}</b>
              </span>
              <button className="btn btn-ghost" style={{ height: 28, padding: '0 8px', fontSize: 12 }} onClick={() => setReplying(null)}>
                Cancel
              </button>
            </div>
          )}
          <div className="row">
            <label className="sr-only" htmlFor="comment">
              {replying ? `Reply to ${replying.name}` : 'Write a comment'}
            </label>
            <input
              ref={input}
              id="comment"
              className="input grow"
              placeholder={replying ? `Reply to ${replying.name}` : 'Write a comment'}
              value={text}
              maxLength={2000}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') send();
              }}
            />
            <button className="icon-btn" style={{ background: 'var(--teal)', color: '#fff' }} aria-label="Send comment" onClick={send} disabled={sending || !text.trim()}>
              <Icon name="send" size={18} />
            </button>
          </div>
        </section>

        <section className="card stack" aria-label="Seen by">
          <div className="row" style={{ alignItems: 'baseline' }}>
            <strong className="grow" style={{ fontFamily: 'var(--display)', fontSize: 18 }}>
              Seen by {viewers.length}
            </strong>
            <span className="small muted">of {Math.max(members.length - 1, 0)} in the team</span>
          </div>
          {canSeeMissing && (
            <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <button className={tab === 'seen' ? 'on' : ''} onClick={() => setTab('seen')}>
                Seen {viewers.length}
              </button>
              <button className={tab === 'not' ? 'on' : ''} onClick={() => setTab('not')} style={tab === 'not' ? undefined : { color: 'var(--clay-dark)' }}>
                Not yet {notYet.length}
              </button>
            </div>
          )}
          <div className="list" style={{ borderRadius: 0 }}>
            {(tab === 'seen' || !canSeeMissing) &&
              viewers.map((s) => {
                const m = memberById(s.uid);
                return (
                  <Link key={s.uid} to={`/u/${s.uid}`} className="list-item" style={{ padding: '8px 0', minHeight: 52 }}>
                    <Avatar member={m} size={38} />
                    <span className="grow title">
                      {m?.preferredName ?? 'Former member'} {m?.nickname && <span className="muted" style={{ fontWeight: 400 }}>@{m.nickname}</span>}
                    </span>
                    <span className="small muted">{s.at ? clock(s.at) : ''}</span>
                  </Link>
                );
              })}
            {tab === 'not' &&
              canSeeMissing &&
              notYet.map((m) => (
                <Link key={m.uid} to={`/u/${m.uid}`} className="list-item" style={{ padding: '8px 0', minHeight: 52 }}>
                  <Avatar member={m} size={38} />
                  <span className="grow title">{m.preferredName}</span>
                  <span className="small" style={{ color: 'var(--clay-dark)' }}>
                    Not yet
                  </span>
                </Link>
              ))}
          </div>
          <div className="row small muted" style={{ alignItems: 'flex-start', background: 'var(--sand-2)', padding: 12, borderRadius: 14 }}>
            <Icon name="eye" size={18} style={{ color: 'var(--teal)', flexShrink: 0 }} />
            <span>Counted automatically when a post stays on someone's screen for 2 seconds. No button to tap.</span>
          </div>
        </section>
      </div>
    </main>
  );
}

/** "Like" under a comment: tap to like or remove, hold and slide for another reaction. */
function CommentReact({ mine, onReact }: { mine: ReactionKind | null; onReact: (k: ReactionKind | null) => void }) {
  const hold = useHoldReact({ mine, onTap: () => onReact(mine ? null : 'like'), onPick: (k) => onReact(k) });
  return (
    <>
      <button
        type="button"
        className="btn btn-ghost"
        {...hold.trigger}
        style={{ ...hold.trigger.style, height: 30, padding: '0 8px', fontSize: 12, borderColor: 'transparent', color: mine ? 'var(--teal)' : 'var(--ink-soft)', fontWeight: 700, gap: 4 }}
        aria-label={mine ? `Your reaction: ${reactionLabel(mine)}. Tap to remove, hold to change` : 'Like. Hold for more reactions'}
      >
        {mine ? (
          <>
            <Pop value={mine}>
              <span style={{ fontSize: 15 }}>{reactionEmoji(mine)}</span>
            </Pop>
            {reactionWord(mine)}
          </>
        ) : (
          'Like'
        )}
      </button>
      {hold.layer}
    </>
  );
}
