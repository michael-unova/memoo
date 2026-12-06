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
import { reactionEmoji, type ReactionKind } from '../lib/catalog';
import { useHoldReact } from '../components/ReactionBar';
import { errorText } from '../data/util';
import { markStorySeenLocally, useStories } from '../hooks/useStories';
import { shortTime } from '../lib/time';

const STORY_MS = 6000;
/** Remembered while Memoo is open: once someone turns the sound off, it stays off. */
let soundOff = false;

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

  const holding = paused || showViewers || typingReply || picking;
  const vid = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(soundOff);
  const [buffering, setBuffering] = useState(false);
  const [videoError, setVideoError] = useState(false);

  // Video stories: start at the kept part, follow the picture for the progress bar, move on at the end.
  useEffect(() => {
    const v = vid.current;
    if (!story?.video || !v) return;
    setVideoError(false);
    setBuffering(true);
    const { start, end } = story.video;
    const go = () => {
      if (Math.abs(v.currentTime - start) > 0.3) v.currentTime = start;
    };
    if (v.readyState >= 1) go();
    else v.addEventListener('loadedmetadata', go, { once: true });
    const onTime = () => {
      const p = (v.currentTime - start) / Math.max(0.1, end - start);
      if (v.currentTime >= end - 0.05) {
        v.pause();
        next();
      } else setProgress(Math.max(0, Math.min(1, p)));
    };
    const onEnded = () => next();
    const onWait = () => setBuffering(true);
    const onPlay = () => setBuffering(false);
    const onErr = () => (setVideoError(true), setBuffering(false));
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('ended', onEnded);
    v.addEventListener('waiting', onWait);
    v.addEventListener('playing', onPlay);
    v.addEventListener('error', onErr);
    return () => {
      v.removeEventListener('loadedmetadata', go);
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('ended', onEnded);
      v.removeEventListener('waiting', onWait);
      v.removeEventListener('playing', onPlay);
      v.removeEventListener('error', onErr);
    };
  }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const v = vid.current;
    if (!story?.video || !v) return;
    if (holding) return void v.pause();
    v.muted = muted;
    void v.play().catch(() => {
      // The phone blocked sound: play silently and offer the sound button.
      v.muted = true;
      setMuted(true);
      soundOff = true;
      void v.play().catch(() => undefined);
    });
  }, [story?.id, holding, muted]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!story || story.video || paused || showViewers || typingReply || picking) return;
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
      toast(reaction ? `${reactionEmoji(reaction)} sent to ${author?.preferredName ?? 'them'}` : `Reply sent to ${author?.preferredName ?? 'them'}`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setSending(false);
    }
  };
  const react = (k: ReactionKind) => {
    setPicking(false);
    void sendToAuthor(reactionEmoji(k), k);
  };
  const hold = useHoldReact({ mine: null, onTap: () => react('love'), onPick: react, onOpenChange: setPicking, disabled: sending });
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
    else {
      setProgress(0);
      if (story?.video && vid.current) vid.current.currentTime = story.video.start;
    }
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
        {story.video ? (
          <video
            key={story.id}
            ref={vid}
            src={story.video.url}
            poster={story.image.url}
            playsInline
            preload="auto"
            muted={muted}
            style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#0E0F14' }}
          />
        ) : (
          <img src={story.image.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        )}
        {story.video && buffering && !videoError && !holding && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
            <span className="vs-spin" aria-label="Loading the video" />
          </div>
        )}
        {story.video && videoError && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', color: '#fff', textAlign: 'center', padding: 30 }}>
            <span style={{ background: 'rgba(0,0,0,0.55)', padding: '12px 16px', borderRadius: 16 }}>This video could not play. Check your connection, or tap to go to the next story.</span>
          </div>
        )}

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
            {story.video && (
              <button
                className="icon-btn"
                style={{ background: 'rgba(255,255,255,0.14)', color: '#fff' }}
                aria-label={muted ? 'Turn the sound on' : 'Turn the sound off'}
                onClick={() => {
                  const m = !muted;
                  soundOff = m;
                  setMuted(m);
                  if (vid.current) vid.current.muted = m;
                }}
              >
                <Icon name={muted ? 'mute' : 'volume'} size={18} />
              </button>
            )}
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
                  <button className="icon-btn" {...hold.trigger} style={{ ...hold.trigger.style, background: 'rgba(255,255,255,0.14)', color: '#fff', fontSize: 22 }} aria-label="Send love. Hold and slide for other reactions" disabled={sending}>
                    {reactionEmoji('love')}
                  </button>
                  <button className="icon-btn" style={{ background: picking ? '#fff' : 'rgba(255,255,255,0.14)', color: picking ? '#12101A' : '#fff' }} aria-label="More reactions" aria-expanded={picking} onClick={(e) => (picking ? hold.close() : hold.openAt(e.currentTarget, false))}>
                    <Icon name="smile" size={20} />
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {hold.layer}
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
