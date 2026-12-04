import { useEffect, useRef, useState } from 'react';
import { useAsk } from '../components/Dialog';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { BubbleLoader } from '../components/Loader';
import { MusicBar } from '../components/Music';
import { Sheet } from '../components/ui';
import { deleteStory, markStoryViewed, watchStoryViews } from '../data/stories';
import { openDirect, sendText } from '../data/chat';
import { ReactionRow } from '../components/MessageBits';
import { REACTION_EMOJI, type ReactionKind } from '../lib/catalog';
import { errorText } from '../data/util';
import { markStorySeenLocally, useStories } from '../hooks/useStories';
import { shortTime } from '../lib/time';

const STORY_MS = 6000;

export function StoryViewer() {
  const { uid = '' } = useParams();
  const me = useMe();
  const { memberById, toast } = useApp();
  const nav = useNavigate();
  const { byAuthor, stories } = useStories();
  const ask = useAsk();
  const list = byAuthor.get(uid) ?? [];
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [viewers, setViewers] = useState<{ uid: string; at: number | null }[]>([]);
  const [showViewers, setShowViewers] = useState(false);
  const started = useRef(Date.now());
  const [reply, setReply] = useState('');
  const [typingReply, setTypingReply] = useState(false);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentFor, setSentFor] = useState<Record<string, ReactionKind | 'reply'>>({});
  const author = memberById(uid);
  const story = list[Math.min(index, list.length - 1)];
  const mine = uid === me.uid;

  useEffect(() => {
    if (!story) return;
    markStorySeenLocally(story.id);
    if (!mine) markStoryViewed(story.id, me.uid);
    started.current = Date.now();
    setProgress(0);
  }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => (mine && story ? watchStoryViews(story.id, setViewers) : undefined), [mine, story?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!story || paused || showViewers || typingReply || picking) return;
    const base = Date.now() - progress * STORY_MS;
    const t = window.setInterval(() => {
      const p = (Date.now() - base) / STORY_MS;
      if (p >= 1) {
        window.clearInterval(t);
        next();
      } else setProgress(p);
    }, 50);
    return () => window.clearInterval(t);
  }, [story?.id, paused, showViewers, typingReply, picking]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Replies and reactions go to the author as a private message, like Instagram. */
  const sendToAuthor = async (text: string, reaction: ReactionKind | null) => {
    if (!story || sending) return;
    setSending(true);
    try {
      const cid = await openDirect(me.uid, uid);
      await sendText(cid, me.uid, text, { story: { storyId: story.id, authorId: uid, url: story.image.url, reaction } });
      setSentFor((m) => ({ ...m, [story.id]: reaction ?? 'reply' }));
      toast(reaction ? `${REACTION_EMOJI[reaction]} sent to ${author?.preferredName ?? 'them'}` : `Reply sent to ${author?.preferredName ?? 'them'}`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setSending(false);
    }
  };
  const react = (k: ReactionKind) => {
    setPicking(false);
    void sendToAuthor(REACTION_EMOJI[k], k);
  };
  const submitReply = () => {
    const t = reply.trim();
    if (!t) return;
    setReply('');
    setTypingReply(false);
    (document.activeElement as HTMLElement | null)?.blur();
    void sendToAuthor(t, null);
  };

  const next = () => {
    if (index < list.length - 1) setIndex((i) => i + 1);
    else {
      // jump to the next person with stories
      const authors = [...byAuthor.keys()];
      const pos = authors.indexOf(uid);
      const after = authors[pos + 1];
      if (after) {
        setIndex(0);
        nav(`/stories/${after}`, { replace: true });
      } else nav(-1);
    }
  };
  const prev = () => {
    if (index > 0) setIndex((i) => i - 1);
    else setProgress(0);
  };

  if (stories.length === 0 && list.length === 0) {
    return (
      <div style={{ position: 'fixed', inset: 0, background: '#0E0F14', display: 'flex' }}>
        <BubbleLoader text="Loading stories" />
      </div>
    );
  }
  if (!story) {
    return (
      <div style={{ position: 'fixed', inset: 0, background: '#0E0F14', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <span>No story right now.</span>
        <button className="btn btn-primary" onClick={() => nav(-1)}>
          Back
        </button>
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 80, background: '#0E0F14', display: 'flex', justifyContent: 'center' }}>
      <div style={{ position: 'relative', width: '100%', maxWidth: 560, height: '100dvh' }}>
        <img src={story.image.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />

        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: 'calc(var(--safe-top) + 10px) 12px 0', background: 'linear-gradient(rgba(0,0,0,0.55), transparent)' }}>
          <div className="row" style={{ gap: 4 }}>
            {list.map((s, i) => (
              <div key={s.id} style={{ flex: 1, height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.3)', overflow: 'hidden' }}>
                <div style={{ height: '100%', background: '#fff', width: `${i < index ? 100 : i === index ? progress * 100 : 0}%` }} />
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: 10, color: '#fff' }}>
            <Avatar member={author} size={36} showMood />
            <div className="grow">
              <div style={{ fontWeight: 700, fontSize: 14 }}>{author?.preferredName ?? 'Former member'}</div>
              <div style={{ fontSize: 12, opacity: 0.8 }}>{shortTime(story.createdAt)}</div>
            </div>
            {mine && (
              <button
                className="icon-btn"
                style={{ background: 'rgba(255,255,255,0.14)', color: '#fff' }}
                aria-label="Delete story"
                onClick={async () => {
                  setPaused(true);
                  if (!(await ask('Delete this story?', 'Delete'))) return setPaused(false);
                  try {
                    await deleteStory(story);
                    nav(-1);
                  } catch (e) {
                    toast(errorText(e));
                    setPaused(false);
                  }
                }}
              >
                <Icon name="trash" size={18} />
              </button>
            )}
            <button className="icon-btn" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff' }} aria-label="Close stories" onClick={() => nav(-1)}>
              <Icon name="close" />
            </button>
          </div>
        </div>

        {story.caption && (
          <div style={{ position: 'absolute', left: 20, right: 20, top: '22%', textAlign: 'center', color: '#fff', fontWeight: 700, fontSize: 22, textShadow: '0 1px 8px rgba(0,0,0,0.7)', pointerEvents: 'none' }}>{story.caption}</div>
        )}

        <button aria-label="Previous story" onClick={prev} style={{ position: 'absolute', left: 0, top: '18%', bottom: '22%', width: '35%', background: 'transparent', border: 0 }} />
        <button
          aria-label="Next story"
          onClick={next}
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => setPaused(false)}
          onPointerLeave={() => setPaused(false)}
          style={{ position: 'absolute', right: 0, top: '18%', bottom: '22%', width: '65%', background: 'transparent', border: 0 }}
        />

        <div style={{ position: 'absolute', left: 12, right: 12, bottom: 'calc(var(--safe-bottom) + 16px)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {story.music && <MusicBar key={story.id} music={story.music} />}
          {mine && (
            <button className="btn" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', alignSelf: 'flex-start' }} onClick={() => setShowViewers(true)}>
              <Icon name="eye" size={18} /> Seen by {viewers.length}
            </button>
          )}
          {!mine && picking && <ReactionRow mine={null} onPick={react} dark />}
          {!mine && (
            <div className="row" style={{ gap: 8 }}>
              <label className="sr-only" htmlFor="story-reply">
                Reply to {author?.preferredName ?? 'this story'}
              </label>
              <input
                id="story-reply"
                value={reply}
                maxLength={1000}
                placeholder={sentFor[story.id] ? 'Sent. Write another message…' : `Reply to ${author?.preferredName ?? 'this story'}…`}
                onChange={(e) => setReply(e.target.value)}
                onFocus={() => setTypingReply(true)}
                onBlur={() => !reply.trim() && setTypingReply(false)}
                onKeyDown={(e) => e.key === 'Enter' && submitReply()}
                enterKeyHint="send"
                style={{ flex: 1, minWidth: 0, height: 46, borderRadius: 23, border: '1.5px solid rgba(255,255,255,0.5)', background: 'rgba(0,0,0,0.35)', color: '#fff', padding: '0 16px', fontSize: 15, outline: 'none' }}
              />
              {reply.trim() ? (
                <button className="icon-btn" style={{ background: 'var(--teal)', color: '#fff' }} aria-label="Send reply" onClick={submitReply} disabled={sending}>
                  <Icon name="send" size={20} />
                </button>
              ) : (
                <>
                  <button className="icon-btn" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', fontSize: 22 }} aria-label="Send love" onClick={() => react('love')} disabled={sending}>
                    {REACTION_EMOJI.love}
                  </button>
                  <button className="icon-btn" style={{ background: picking ? '#fff' : 'rgba(255,255,255,0.14)', color: picking ? '#12101A' : '#fff' }} aria-label="More reactions" aria-expanded={picking} onClick={() => setPicking((p) => !p)}>
                    <Icon name="smile" size={20} />
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <Sheet open={showViewers} onClose={() => setShowViewers(false)} title={`Seen by ${viewers.length}`}>
        <div className="list" style={{ background: 'var(--sand-2)' }}>
          {viewers.length === 0 && <div className="empty">Nobody yet.</div>}
          {viewers.map((v) => {
            const m = memberById(v.uid);
            return (
              <div key={v.uid} className="list-item">
                <Avatar member={m} size={38} />
                <span className="grow title">{m?.preferredName ?? 'Former member'}</span>
                <span className="small muted">{shortTime(v.at)}</span>
              </div>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}
