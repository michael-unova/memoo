import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { ListSkeleton } from '../components/Loader';
import { BackButton, Empty } from '../components/ui';
import { loadSearchIndex, type SearchIndex } from '../data/search';
import { IDEA_FIELDS } from '../data/ideas';
import { POST_TYPES, TITLES } from '../lib/catalog';
import { highlight, matches } from '../lib/search';
import { shortTime } from '../lib/time';

type Scope = 'all' | 'people' | 'posts' | 'albums' | 'ideas';
const SCOPES: { id: Scope; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'people', label: 'People' },
  { id: 'posts', label: 'Posts' },
  { id: 'albums', label: 'Albums' },
  { id: 'ideas', label: 'Ideas' },
];
const RECENT_KEY = 'memoo.recentSearches';

function Mark({ text, q }: { text: string; q: string }) {
  return (
    <>
      {highlight(text, q).map((p, i) =>
        p.hit ? (
          <mark key={i} style={{ background: '#FDF3C7', color: 'inherit', borderRadius: 4 }}>
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

function readRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export function Search() {
  const { members, memberById } = useApp();
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [failed, setFailed] = useState(false);
  const [recent, setRecent] = useState<string[]>(readRecent);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    loadSearchIndex()
      .then(setIndex)
      .catch(() => setFailed(true));
  }, []);

  const term = q.trim();
  const remember = () => {
    if (term.length < 2) return;
    const next = [term, ...recent.filter((r) => r.toLowerCase() !== term.toLowerCase())].slice(0, 8);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const results = useMemo(() => {
    if (term.length < 1) return null;
    return {
      people: members.filter((m) => matches(`${m.preferredName} ${m.nickname} ${m.bio} ${m.team} ${TITLES[m.title].label}`, term)).slice(0, 20),
      posts: (index?.posts ?? []).filter((p) => matches(p.text, term)).slice(0, 30),
      albums: (index?.albums ?? []).filter((a) => matches(a.title, term)).slice(0, 20),
      ideas: (index?.ideas ?? []).filter((i) => matches(`${i.title} ${i.details}`, term)).slice(0, 20),
    };
  }, [term, members, index]);

  const show = (s: Scope) => scope === 'all' || scope === s;
  const nothing = results && results.people.length + results.posts.length + results.albums.length + results.ideas.length === 0;

  return (
    <main className="screen">
      <header className="topbar">
        <BackButton />
        <div className="row grow" style={{ height: 46, borderRadius: 23, background: 'var(--paper)', border: '1.5px solid var(--teal)', padding: '0 14px', gap: 8 }}>
          <Icon name="search" size={18} style={{ color: 'var(--muted)' }} />
          <label htmlFor="search" className="sr-only">
            Search Memoo
          </label>
          <input
            ref={input}
            id="search"
            type="search"
            enterKeyHint="search"
            placeholder="Search people, posts, albums, ideas"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && remember()}
            onBlur={remember}
            style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', fontSize: 16, outline: 'none' }}
          />
          {q && (
            <button className="icon-btn plain" style={{ width: 30, height: 30 }} aria-label="Clear search" onClick={() => setQ('')}>
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
      </header>

      <div className="chips">
        {SCOPES.map((s) => (
          <button key={s.id} className={`chip${scope === s.id ? ' active' : ''}`} onClick={() => setScope(s.id)}>
            {s.label}
          </button>
        ))}
      </div>

      <div className="pad stack">
        {!results && (
          <>
            {recent.length > 0 && (
              <>
                <div className="section-label">Recent searches</div>
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  {recent.map((r) => (
                    <button key={r} className="chip" onClick={() => setQ(r)}>
                      {r}
                    </button>
                  ))}
                </div>
              </>
            )}
            {recent.length === 0 && <Empty title="Find anything">Search a colleague, a post, an album or an idea.</Empty>}
          </>
        )}

        {results && !index && !failed && show('posts') && <ListSkeleton rows={3} />}
        {failed && <div className="small muted">Posts and albums could not load. People search still works.</div>}
        {nothing && index && <Empty title={`Nothing found for "${term}"`}>Try another word.</Empty>}

        {results && show('people') && results.people.length > 0 && (
          <>
            <div className="section-label">People</div>
            <div className="list">
              {results.people.map((m) => (
                <Link key={m.uid} to={`/u/${m.uid}`} className="list-item" onClick={remember}>
                  <Avatar member={m} size={42} showMood />
                  <div className="grow">
                    <div className="title">
                      <Mark text={m.preferredName} q={term} />
                    </div>
                    <div className="sub">
                      @<Mark text={m.nickname} q={term} /> · {TITLES[m.title].label}
                      {m.team ? ` · ${m.team}` : ''}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}

        {results && show('albums') && results.albums.length > 0 && (
          <>
            <div className="section-label">Albums</div>
            <div className="list">
              {results.albums.map((a) => (
                <Link key={a.id} to={`/albums/${a.id}`} className="list-item" onClick={remember}>
                  {a.cover ? (
                    <img src={a.cover.url} alt="" style={{ width: 52, height: 52, borderRadius: 12, objectFit: 'cover' }} />
                  ) : (
                    <span className="avatar" style={{ width: 52, height: 52, borderRadius: 12, background: 'var(--teal)', color: '#fff' }}>
                      <Icon name="image" />
                    </span>
                  )}
                  <div className="grow">
                    <div className="title">
                      <Mark text={a.title} q={term} />
                    </div>
                    <div className="sub">{a.photoCount} photos</div>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}

        {results && show('posts') && results.posts.length > 0 && (
          <>
            <div className="section-label">Posts</div>
            {results.posts.map((p) => {
              const a = memberById(p.authorId);
              const t = POST_TYPES[p.type];
              return (
                <Link key={p.id} to={`/post/${p.id}`} className="card stack" style={{ gap: 6, textDecoration: 'none', color: 'inherit' }} onClick={remember}>
                  <div className="row" style={{ gap: 8 }}>
                    <Avatar member={a} size={28} />
                    <strong className="small">{a?.preferredName ?? 'Former member'}</strong>
                    {p.type !== 'info' && (
                      <span className="tag" style={{ background: t.bg, color: t.fg }}>
                        {t.label}
                      </span>
                    )}
                    <span className="small muted" style={{ marginLeft: 'auto' }}>
                      {shortTime(p.createdAt)}
                    </span>
                  </div>
                  <span style={{ fontSize: 14, lineHeight: 1.4, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' }}>
                    <Mark text={p.text} q={term} />
                  </span>
                </Link>
              );
            })}
          </>
        )}

        {results && show('ideas') && results.ideas.length > 0 && (
          <>
            <div className="section-label">Ideas</div>
            <div className="list">
              {results.ideas.map((i) => (
                <Link key={i.id} to={`/ideas/${i.id}`} className="list-item" onClick={remember}>
                  <span style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 20, width: 36, textAlign: 'center' }}>{i.score}</span>
                  <div className="grow">
                    <div className="title" style={{ fontSize: 14 }}>
                      <Mark text={i.title} q={term} />
                    </div>
                    <div className="sub">{IDEA_FIELDS[i.field].label}</div>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
