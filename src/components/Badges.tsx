import { useContext, useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppStateContext } from '../AppContext';
import { CHAMP_TITLE, badgesOf, type ChampGame } from '../data/champions';
import { lockScroll } from '../lib/scrollLock';

/** Gold round badge: dice for Ludo, the Fanorona board for Fanorona, a crown for chess, a star for streaks. */
export function BadgeIcon({ kind, size = 22 }: { kind: ChampGame | 'streak'; size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={kind === 'streak' ? 'Win streak badge' : `${CHAMP_TITLE[kind].title} badge`} style={{ display: 'block', flexShrink: 0, filter: 'drop-shadow(0 1px 1.5px rgba(0,0,0,0.25))' }}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FBBF24" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="11" fill={`url(#g${id})`} stroke="#fff" strokeWidth="1.5" />
      {kind === 'ludo' && (
        <>
          <rect x="6.5" y="6.5" width="11" height="11" rx="2.6" fill="#fff" />
          <circle cx="9.6" cy="9.6" r="1.25" fill="#B45309" />
          <circle cx="12" cy="12" r="1.25" fill="#B45309" />
          <circle cx="14.4" cy="14.4" r="1.25" fill="#B45309" />
        </>
      )}
      {kind === 'fanorona' && (
        <>
          <path d="M6.5 6.5h11M6.5 12h11M6.5 17.5h11M6.5 6.5v11M12 6.5v11M17.5 6.5v11M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" fill="none" />
          <circle cx="12" cy="12" r="1.9" fill="#fff" />
        </>
      )}
      {kind === 'dominoes' && (
        <>
          <rect x="8.5" y="5" width="7" height="14" rx="1.6" fill="#fff" />
          <line x1="9.6" y1="12" x2="14.4" y2="12" stroke="#B45309" strokeWidth="0.9" />
          <circle cx="12" cy="8.5" r="1.1" fill="#B45309" />
          <circle cx="10.6" cy="14.4" r="1" fill="#B45309" />
          <circle cx="13.4" cy="16.6" r="1" fill="#B45309" />
        </>
      )}
      {kind === 'chess' && <path d="M6 16.5h12l-1.2-7-3.3 3-1.5-5.5-1.5 5.5-3.3-3z" fill="#fff" />}
      {kind === 'streak' && <path d="M12 5.2l2 4.3 4.7.5-3.5 3.2 1 4.6L12 15.4l-4.2 2.4 1-4.6L5.3 10l4.7-.5z" fill="#fff" />}
    </svg>
  );
}

/** The badges of a person, for next to their name. Shows nothing outside the app or when they have none. */
export function NameBadges({ uid, size = 16 }: { uid: string; size?: number }) {
  const app = useContext(AppStateContext);
  if (!app) return null;
  const list = badgesOf(app.champions, uid);
  if (!list.length) return null;
  return (
    <span className="name-badges" title={list.map((g) => `${CHAMP_TITLE[g].title} this week`).join(', ')}>
      {list.map((g) => (
        <BadgeIcon key={g} kind={g} size={size} />
      ))}
    </span>
  );
}

const SEEN_KEY = 'memoo.badgeSeen';

function seenList(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

/** Full-screen celebration, once, when I become a champion. */
export function BadgeEarned() {
  const app = useContext(AppStateContext);
  const nav = useNavigate();
  const me = app?.me?.uid ?? '';
  const c = app?.champions;
  const [shown, setShown] = useState<ChampGame | null>(null);

  useEffect(() => {
    if (!c || !me || !c.week) return;
    const mine = badgesOf(c, me);
    const seen = seenList();
    const next = mine.find((g) => !seen.includes(`${c.week}:${g}`));
    setShown(next ?? null);
  }, [c, me]);

  useEffect(() => {
    if (!shown) return;
    return lockScroll();
  }, [shown]);

  if (!shown || !c) return null;
  const w = c.winners[shown]!;
  const close = (to?: string) => {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seenList(), `${c.week}:${shown}`].slice(-30)));
    } catch {
      // private mode: it may show again, which is fine
    }
    setShown(null);
    if (to) nav(to);
  };
  const shownWeek = c.showWeek ? new Date(`${c.showWeek}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) : '';

  return (
    <div className="badge-earned" role="dialog" aria-modal="true" aria-label={`You are this week's ${CHAMP_TITLE[shown].title}`}>
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 18 }, (_, i) => (
          <span key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 6) * 0.35}s`, background: ['#D9443A', '#E0A81E', '#1E9E6A', '#2F6FD6', '#F0743E'][i % 5] }} />
        ))}
      </div>
      <div className="badge-earned-body">
        <span className="badge-earned-date">{shownWeek.toUpperCase()}</span>
        <span className="badge-earned-medal">
          <BadgeIcon kind={shown} size={150} />
        </span>
        <h1>
          You're this week's
          <br />
          {CHAMP_TITLE[shown].title}
        </h1>
        <p>
          {w.wins} {w.wins === 1 ? 'win' : 'wins'}, {w.points} points. Everyone sees this badge on your profile and next to your name in the Feed and chats until Saturday.
        </p>
        <div className="badge-earned-actions">
          <button className="btn btn-lg btn-block" style={{ background: '#FBBF24', color: '#3D2A00' }} onClick={() => close('/')}>
            See it on the Feed
          </button>
          <button className="btn btn-lg btn-block" style={{ background: 'transparent', color: '#F4F1EC' }} onClick={() => close('/me')}>
            See my profile
          </button>
        </div>
      </div>
    </div>
  );
}
