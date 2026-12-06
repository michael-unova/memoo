import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Wordmark } from '../components/Logo';
import { UploadBanner } from '../components/UploadBanner';
import { Icon } from '../components/Icon';
import { PostSkeleton } from '../components/Loader';
import { NewPostSheet } from '../components/NewPostSheet';
import { NewStorySheet } from '../components/NewStorySheet';
import { VideoStory } from '../components/VideoStory';
import { PostCard } from '../components/PostCard';
import { PullToRefresh } from '../components/PullToRefresh';
import { PushBanner } from '../components/PushBanner';
import { ChampionsCard, TodayCard } from '../components/TodayCard';
import { SecretCards } from './Secret';
import { ClockCard } from './Clock';
import { Empty, Sheet } from '../components/ui';
import { useStories } from '../hooks/useStories';
import { POST_TYPES, POST_TYPE_ORDER, activeMood, moodStyle, type PostType } from '../lib/catalog';
import { watchFeed } from '../data/posts';
import type { Member, Post } from '../data/types';

const PAGE = 20;

function StoryBubble({ member, hasStory, seen, video, onClick, label, labelColor }: { member: Member; hasStory: boolean; seen: boolean; video?: boolean; onClick: () => void; label: string; labelColor?: string }) {
  return (
    <button className="story" onClick={onClick}>
      <span className="story-ring" style={{ position: 'relative', display: 'inline-flex', borderRadius: '50%', padding: 3, border: `3px solid ${hasStory ? (seen ? 'var(--line-2)' : '#F0743E') : 'transparent'}` }}>
        <Avatar member={member} size={hasStory ? 54 : 60} showMood={!hasStory} badge={false} />
        {hasStory && video && (
          <span className="story-play" aria-label="Video story">
            <Icon name="play" size={10} />
          </span>
        )}
      </span>
      <span style={labelColor ? { color: labelColor } : undefined}>{label}</span>
    </button>
  );
}

export function Feed() {
  const me = useMe();
  const { members, unreadNotes } = useApp();
  const nav = useNavigate();
  const [filter, setFilter] = useState<PostType | null>(null);
  const [max, setMax] = useState(PAGE);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [composing, setComposing] = useState(false);
  const [storyMenu, setStoryMenu] = useState(false);
  const [newStory, setNewStory] = useState(false);
  const [newVideo, setNewVideo] = useState(false);
  const { byAuthor, allSeen } = useStories();

  useEffect(() => {
    setError(null);
    return watchFeed(filter, max, setPosts, () => setError('Could not load posts. Check your connection.'));
  }, [filter, max, refreshKey]);

  useEffect(() => {
    setMax(PAGE);
    setPosts(null);
  }, [filter]);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  const people = members
    .filter((m) => m.uid !== me.uid && (byAuthor.has(m.uid) || activeMood(m.mood)))
    .sort((a, b) => Number(byAuthor.has(b.uid) && !allSeen(b.uid)) - Number(byAuthor.has(a.uid) && !allSeen(a.uid)));
  const myStories = byAuthor.has(me.uid);

  return (
    <main className="screen">
      <header className="topbar">
        <div className="grow">
          <Wordmark size={28} />
        </div>
        <button className="btn btn-primary" onClick={() => setComposing(true)} style={{ height: 44, padding: '0 14px 0 10px', borderRadius: 22, gap: 4, fontSize: 14 }}>
          <Icon name="plus" size={20} stroke={2.6} />
          Post
        </button>
        <Link to="/search" className="icon-btn" aria-label="Search">
          <Icon name="search" size={20} />
        </Link>
        <Link to="/notifications" className="icon-btn" aria-label={unreadNotes ? `Notifications, ${unreadNotes} new` : 'Notifications'} style={{ position: 'relative' }}>
          <Icon name="bell" size={20} />
          {unreadNotes > 0 && <span className="count-badge">{unreadNotes > 99 ? '99+' : unreadNotes}</span>}
        </Link>
      </header>
      <UploadBanner />

      <PullToRefresh onRefresh={refresh}>
        <div className="stories" aria-label="Stories and humeur">
          <div className="story" style={{ position: 'relative' }}>
            <button style={{ border: 0, background: 'none', padding: 0, position: 'relative', display: 'inline-flex' }} onClick={() => setStoryMenu(true)} aria-label="Your story and humeur">
              <span style={{ display: 'inline-flex', borderRadius: '50%', padding: 3, border: `3px solid ${myStories ? '#F0743E' : 'transparent'}` }}>
                <Avatar member={me} size={myStories ? 54 : 60} showMood={!myStories} badge={false} />
              </span>
              <span className="icon-btn" style={{ position: 'absolute', right: -2, bottom: -2, width: 24, height: 24, background: 'var(--teal)', color: '#fff', border: '2px solid var(--sand)' }}>
                <Icon name="plus" size={12} stroke={3} />
              </span>
            </button>
            <span>You</span>
          </div>
          {people.map((m) => {
            const has = byAuthor.has(m.uid);
            const mood = activeMood(m.mood);
            const s = mood ? moodStyle(mood) : null;
            return (
              <StoryBubble
                key={m.uid}
                member={m}
                hasStory={has}
                seen={allSeen(m.uid)}
                video={(byAuthor.get(m.uid) ?? []).some((x) => x.video)}
                onClick={() => nav(has ? `/stories/${m.uid}` : `/u/${m.uid}`)}
                label={s ? s.label : m.preferredName}
                labelColor={s?.fg}
              />
            );
          })}
        </div>

        <div className="pad stack" style={{ gap: 10, marginBottom: 12 }}>
          <ClockCard />
          <SecretCards />
          <ChampionsCard />
          <TodayCard />
        </div>

        <PushBanner />

        <div className="chips" role="tablist" aria-label="Filter posts">
          <button role="tab" aria-selected={filter === null} className={`chip${filter === null ? ' active' : ''}`} onClick={() => setFilter(null)}>
            All
          </button>
          {POST_TYPE_ORDER.map((t) => {
            const s = POST_TYPES[t];
            const on = filter === t;
            return (
              <button key={t} role="tab" aria-selected={on} className="chip" style={on ? { background: s.fg, color: '#fff' } : { background: s.bg, color: s.fg }} onClick={() => setFilter(t)}>
                {s.label}
              </button>
            );
          })}
          <Link to="/ideas" className="chip" style={{ background: '#FDF3C7', color: '#7A5A00', textDecoration: 'none' }}>
            <Icon name="bulb" size={16} /> Ideas
          </Link>
        </div>

        <div className="pad stack">
          {error && <Empty title="Offline">{error}</Empty>}
          {!posts && !error && (
            <>
              <PostSkeleton />
              <PostSkeleton />
            </>
          )}
          {posts && posts.length === 0 && (
            <Empty title={filter ? `No ${POST_TYPES[filter].label.toLowerCase()} posts yet` : 'Nothing here yet'}>Tap Post to write the first one.</Empty>
          )}
          {posts?.map((p) => <PostCard key={p.id} post={p} />)}
          {posts && posts.length >= max && (
            <button className="btn btn-ghost btn-block" onClick={() => setMax((m) => m + PAGE)}>
              Show older posts
            </button>
          )}
        </div>
      </PullToRefresh>

      <NewPostSheet open={composing} onClose={() => setComposing(false)} />
      <NewStorySheet open={newStory} onClose={() => setNewStory(false)} />
      <VideoStory open={newVideo} onClose={() => setNewVideo(false)} />

      <Sheet open={storyMenu} onClose={() => setStoryMenu(false)} title="Share with the team">
        <div className="list" style={{ background: 'var(--sand-2)' }}>
          {myStories && (
            <button className="list-item" onClick={() => (setStoryMenu(false), nav(`/stories/${me.uid}`))}>
              <span className="icon-btn" style={{ background: 'var(--clay-soft)', color: 'var(--clay)' }}>
                <Icon name="eye" />
              </span>
              <span className="grow title">See my story and who viewed it</span>
            </button>
          )}
          <button className="list-item" onClick={() => (setStoryMenu(false), setNewStory(true))}>
            <span className="icon-btn" style={{ background: 'var(--teal-soft)', color: 'var(--teal)' }}>
              <Icon name="camera" />
            </span>
            <span className="grow">
              <span className="title" style={{ display: 'block' }}>
                Add a photo story
              </span>
              <span className="sub">A photo with a song, gone after 24 hours</span>
            </span>
          </button>
          <button className="list-item" onClick={() => (setStoryMenu(false), setNewVideo(true))}>
            <span className="icon-btn" style={{ background: 'var(--clay-soft)', color: 'var(--clay)' }}>
              <Icon name="video" />
            </span>
            <span className="grow">
              <span className="title" style={{ display: 'block' }}>
                Add a video story <span className="new-tag">NEW</span>
              </span>
              <span className="sub">Up to 30 seconds, gone after 24 hours</span>
            </span>
          </button>
          <button className="list-item" onClick={() => (setStoryMenu(false), nav('/humeur'))}>
            <span className="icon-btn" style={{ background: '#FCE7F3', color: '#9D174D' }}>
              <Icon name="smile" />
            </span>
            <span className="grow">
              <span className="title" style={{ display: 'block' }}>
                Set my humeur
              </span>
              <span className="sub">How you feel today</span>
            </span>
          </button>
        </div>
      </Sheet>
    </main>
  );
}
