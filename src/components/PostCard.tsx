import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Avatar, FaceStack } from './Avatar';
import { Icon } from './Icon';
import { VoicePlayer } from './Voice';
import { LinkEmbed, MusicBar } from './Music';
import { Lightbox } from './ui';
import { useApp } from '../AppContext';
import { useSeenTracker } from '../hooks/useSeenTracker';
import { POST_TYPES, REACTIONS, REACTION_LABEL, type ReactionKind } from '../lib/catalog';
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

  const react = async (k: ReactionKind) => {
    const next = mine === k ? null : k;
    setMine(next);
    try {
      await setReaction(post.id, uid, next);
    } catch (e) {
      setMine(mine);
      toast(errorText(e));
    }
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
  const total = Object.values(post.reactionCounts).reduce((a, b) => a + (b ?? 0), 0);

  return (
    <article ref={seenRef as React.RefObject<HTMLElement>} className="post" style={{ borderTopColor: post.type === 'info' ? 'transparent' : t.bar }}>
      <div className="row">
        <Link to={`/u/${post.authorId}`} aria-label={author?.preferredName ?? 'Profile'}>
          <Avatar member={author} size={42} showMood />
        </Link>
        <div className="grow">
          <div className="post-name ellipsis">
            {author?.preferredName ?? 'Former member'} {author?.nickname && <span>@{author.nickname}</span>}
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
              <button key={img.path || i} onClick={() => setPhoto(img.url)} aria-label={`Open photo ${i + 1}`}>
                <img src={img.url} alt="" loading="lazy" width={img.width} height={img.height} />
              </button>
            ))}
          </div>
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

      <div className="reaction-bar">
        {REACTIONS.map((k) => (
          <button key={k} className={`reaction${mine === k ? ' on' : ''}`} onClick={() => react(k)} aria-pressed={mine === k}>
            {REACTION_LABEL[k]}
            {post.reactionCounts[k] ? ` ${post.reactionCounts[k]}` : ''}
          </button>
        ))}
      </div>

      <Link to={`/post/${post.id}`} className="seen-line" style={{ textDecoration: 'none' }}>
        {post.seenPreview.length > 0 && <FaceStack members={post.seenPreview.map(memberById)} />}
        <span className="grow">{post.authorId === uid || post.seenCount > 0 ? seenSummary(seenNames, post.seenCount) : ''}</span>
        <span className="muted">
          {total > 0 ? `${total} reactions · ` : ''}
          {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
        </span>
      </Link>

      <Lightbox src={photo} onClose={() => setPhoto(null)} />
    </article>
  );
}
