import { useEffect, useMemo, useState } from 'react';
import { useAsk } from '../components/Dialog';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { PostCard } from '../components/PostCard';
import { BackButton, Empty, Spinner } from '../components/ui';
import { addComment, deleteComment, deletePost, watchComments, watchPost, watchSeen } from '../data/posts';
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
      await addComment(post.id, me.uid, text);
      setText('');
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
          {comments.map((c) => {
            const a = memberById(c.authorId);
            return (
              <div key={c.id} className="row" style={{ alignItems: 'flex-start' }}>
                <Avatar member={a} size={32} />
                <div className="grow" style={{ background: 'var(--sand-2)', borderRadius: 14, padding: '8px 12px' }}>
                  <div className="small" style={{ fontWeight: 700 }}>
                    {a?.preferredName ?? 'Former member'} <span className="muted" style={{ fontWeight: 400 }}>{shortTime(c.createdAt)}</span>
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.text}</div>
                </div>
                {(c.authorId === me.uid || me.role === 'admin') && (
                  <button className="icon-btn plain" style={{ width: 32, height: 32 }} aria-label="Delete comment" onClick={() => deleteComment(post.id, c.id).catch((e) => toast(errorText(e)))}>
                    <Icon name="trash" size={16} />
                  </button>
                )}
              </div>
            );
          })}
          <div className="row">
            <label className="sr-only" htmlFor="comment">
              Write a comment
            </label>
            <input
              id="comment"
              className="input grow"
              placeholder="Write a comment"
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
