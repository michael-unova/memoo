import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Wordmark } from '../components/Logo';
import { Icon } from '../components/Icon';
import { PostCard } from '../components/PostCard';
import { PushBanner } from '../components/PushBanner';
import { Empty, Spinner } from '../components/ui';
import { POST_TYPES, POST_TYPE_ORDER, activeMood, moodStyle, type PostType } from '../lib/catalog';
import { watchFeed } from '../data/posts';
import type { Post } from '../data/types';

const PAGE = 20;

export function Feed() {
  const me = useMe();
  const { members } = useApp();
  const [filter, setFilter] = useState<PostType | null>(null);
  const [max, setMax] = useState(PAGE);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPosts(null);
    setError(null);
    return watchFeed(filter, max, setPosts, () => setError('Could not load posts. Check your connection.'));
  }, [filter, max]);

  useEffect(() => setMax(PAGE), [filter]);

  const withMood = members.filter((m) => m.uid !== me.uid && activeMood(m.mood));

  return (
    <main className="screen">
      <header className="topbar">
        <div className="grow">
          <Wordmark size={28} />
        </div>
        <Link to="/about" className="icon-btn" aria-label="About Memoo">
          <Icon name="info" size={20} />
        </Link>
      </header>

      <div className="stories" aria-label="Team humeur">
        <Link to="/humeur" className="story">
          <span style={{ position: 'relative', display: 'inline-flex' }}>
            <Avatar member={me} size={60} showMood />
            <span className="icon-btn" style={{ position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, background: 'var(--teal)', color: '#fff', border: '2px solid var(--sand)' }}>
              <Icon name="plus" size={12} stroke={3} />
            </span>
          </span>
          <span>Your humeur</span>
        </Link>
        {withMood.map((m) => {
          const s = moodStyle(activeMood(m.mood)!);
          return (
            <Link key={m.uid} to={`/u/${m.uid}`} className="story">
              <Avatar member={m} size={60} showMood />
              <span style={{ color: s.fg }}>{s.label}</span>
            </Link>
          );
        })}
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
      </div>

      <div className="pad stack">
        {error && <Empty title="Offline">{error}</Empty>}
        {!posts && !error && <Spinner />}
        {posts && posts.length === 0 && (
          <Empty title={filter ? `No ${POST_TYPES[filter].label.toLowerCase()} posts yet` : 'Nothing here yet'}>Tap + to write the first post.</Empty>
        )}
        {posts?.map((p) => <PostCard key={p.id} post={p} />)}
        {posts && posts.length >= max && (
          <button className="btn btn-ghost btn-block" onClick={() => setMax((m) => m + PAGE)}>
            Show older posts
          </button>
        )}
      </div>
    </main>
  );
}
