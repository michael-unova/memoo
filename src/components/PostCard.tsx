import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Avatar, FaceStack } from './Avatar';
import { NameBadges } from './Badges';
import { Icon } from './Icon';
import { VoicePlayer } from './Voice';
import { LinkEmbed, MusicBar } from './Music';
import { Lightbox } from './ui';
import { useApp } from '../AppContext';
import { useSeenTracker } from '../hooks/useSeenTracker';
import { POST_TYPES, type ReactionKind } from '../lib/catalog';
import { ReactionButton } from './Reactions';
import { seenSummary } from '../lib/status';
import { friendlyDate, shortTime } from '../lib/time';
import { setReaction, watchMyReaction } from '../data/posts';
import { addEvent } from '../data/calendar';
import { errorText } from '../data/util';
import type { Post } from '../data/types';

interface Props {
  post: Post;
  linkToDetail?: boolean;
}

export function PostCard({ post, linkToDetail = true }: Props) {
  const { me, memberById, toast } = useApp();
  const nav = useNavigate();
  const uid = me?.uid ?? '';
  const seenRef = useSeenTracker(post.id, uid, post.authorId);
  const [photo, setPhoto] = useState<string | null>(null);
  const [mine, setMine] = useState<ReactionKind | null>(null);
  const author = memberById(post.authorId);
  const t = POST_TYPES[post.type];

  useEffect(() => (uid ? watchMyReaction(post.id, uid, setMine) : undefined), [post.id, uid]);

  const react = async (next: ReactionKind | null) => {
    try {
      setMine(next);
      await setReaction(post.id, uid, next);
    } catch (e) {
      setMine(mine);
      toast(errorText(e));
    }
  };

  // One tap opens the photo; a quick second tap loves the post instead.
  const [burst, setBurst] = useState(0);
  const lastTap = useRef<{ at: number; t: number | null }>({ at: 0, t: null });
  const tapPhoto = (url: string) => {
    const now = Date.now();
    const l = lastTap.current;
    if (now - l.at < 280 && l.t) {
      window.clearTimeout(l.t);
      lastTap.current = { at: 0, t: null };
      setBurst((b) => b + 1);
      try {
        navigator.vibrate?.(15);
      } catch {
        // ignore
      }
      if (mine !== 'love') void react('love');
      return;
    }
    const t = window.setTimeout(() => {
      lastTap.current = { at: 0, t: null };
      setPhoto(url);
    }, 280);
    lastTap.current = { at: now, t };
  };

  const addToCalendar = async () => {
    if (!post.eventDate) return;
    try {
      await addEvent(uid, {
        title: post.text.split('\n')[0].slice(0, 80) || t.label,
        date: post.eventDate,
        start: '',
        end: '',
        kind: 'event',
        visibility: 'everyone',
      });
      toast('Added to your calendar');
    } catch (e) {
      toast(errorText(e));
    }
  };

  const seenNames = post.seenPreview.map((id) => memberById(id)?.preferredName).filter((n): n is string => !!n);

  return (
    <article ref={seenRef as React.RefObject<HTMLElement>} className="post" style={{ borderTopColor: post.type === 'info' ? 'transparent' : t.bar }}>
      <div className="row">
        <Link to={`/u/${post.authorId}`} aria-label={author?.preferredName ?? 'Profile'}>
          <Avatar member={author} size={42} showMood />
        </Link>
        <div className="grow">
          <div className="post-name ellipsis">
            {author?.preferredName ?? 'Former member'} <NameBadges uid={post.authorId} size={15} /> {author?.nickname && <span>@{author.nickname}</span>}
          </div>
          <div className="post-meta">{shortTime(post.createdAt)}</div>
        </div>
        {post.type !== 'info' && (
          <span className="tag" style={{ background: t.bg, color: t.fg }}>
            {t.label}
          </span>
        )}
      </div>

      {post.text && (
        <p className="post-text" onClick={linkToDetail ? () => nav(`/post/${post.id}`) : undefined}>
          {post.text}
        </p>
      )}

      {post.eventDate && (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="date-pill" style={{ background: t.bg, color: t.fg }}>
            <Icon name="calendar" size={16} />
            {friendlyDate(post.eventDate)}
          </span>
          <button className="btn btn-soft" style={{ height: 36, fontSize: 13 }} onClick={addToCalendar}>
            Add to my calendar
          </button>
        </div>
      )}

      {post.images.length > 0 && (
        <div style={{ position: 'relative' }}>
          <div className={`gallery n${Math.min(post.images.length, 6)}`}>
            {post.images.map((img, i) => (
              <button key={img.path || i} onClick={() => tapPhoto(img.url)} aria-label={`Open photo ${i + 1}. Double-tap to love`}>
                <img src={img.url} alt="" loading="lazy" width={img.width} height={img.height} />
              </button>
            ))}
          </div>
          {burst > 0 && (
            <span key={burst} className="heart-burst" aria-hidden="true">
              ❤️
            </span>
          )}
          {post.music && (
            <div style={{ position: 'absolute', left: 10, right: 10, bottom: 10 }}>
              <MusicBar music={post.music} />
            </div>
          )}
        </div>
      )}
      {post.music && post.images.length === 0 && <MusicBar music={post.music} dark={false} />}

      {post.voice && <VoicePlayer voice={post.voice} />}
      {post.musicLink && <LinkEmbed url={post.musicLink} />}

      <ReactionButton postId={post.id} mine={mine} counts={post.reactionCounts} onReact={react} />

      <Link to={`/post/${post.id}`} className="seen-line" style={{ textDecoration: 'none' }}>
        {post.seenPreview.length > 0 && <FaceStack members={post.seenPreview.map(memberById)} />}
        <span className="grow">{post.authorId === uid || post.seenCount > 0 ? seenSummary(seenNames, post.seenCount) : ''}</span>
        <span className="muted">
          {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
        </span>
      </Link>

      <Lightbox src={photo} onClose={() => setPhoto(null)} />
    </article>
  );
}
