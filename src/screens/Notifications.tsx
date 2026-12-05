import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon, type IconName } from '../components/Icon';
import { BackButton, Empty } from '../components/ui';
import { markAllNotesRead, markNoteRead, type Note, type NoteType } from '../data/notifications';
import { errorText } from '../data/util';
import { shortTime } from '../lib/time';

const BADGE: Record<NoteType, { icon: IconName; bg: string; fg: string }> = {
  urgent: { icon: 'bell', bg: '#DC2626', fg: '#fff' },
  post: { icon: 'home', bg: '#0E7C66', fg: '#fff' },
  mention: { icon: 'chat', bg: '#4C2F99', fg: '#fff' },
  reaction: { icon: 'smile', bg: '#DB2777', fg: '#fff' },
  comment: { icon: 'comment', bg: '#1E4E79', fg: '#fff' },
  game: { icon: 'game', bg: '#C2410C', fg: '#fff' },
  album: { icon: 'image', bg: '#0A5E4D', fg: '#fff' },
  idea: { icon: 'bulb', bg: '#7A5A00', fg: '#fff' },
  reminder: { icon: 'clock', bg: '#1B1F2A', fg: '#fff' },
  note: { icon: 'edit', bg: '#CA8A04', fg: '#fff' },
  trip: { icon: 'flag', bg: '#2F6FD6', fg: '#fff' },
  money: { icon: 'star', bg: '#0E7C66', fg: '#fff' },
  champion: { icon: 'trophy', bg: '#D97706', fg: '#fff' },
  secret: { icon: 'gift', bg: '#C0262D', fg: '#fff' },
  clock: { icon: 'clock', bg: '#F0743E', fg: '#fff' },
};

type Filter = 'all' | 'mentions' | 'games';

export function Notifications() {
  const me = useMe();
  const { notes, memberById, toast } = useApp();
  const nav = useNavigate();
  const [filter, setFilter] = useState<Filter>('all');

  const shown = notes.filter((n) => filter === 'all' || (filter === 'mentions' ? n.type === 'mention' || n.type === 'comment' : n.type === 'game' || n.type === 'champion'));
  const fresh = shown.filter((n) => !n.read);
  const earlier = shown.filter((n) => n.read);

  const open = (n: Note) => {
    if (!n.read) markNoteRead(me.uid, n.id).catch(() => undefined);
    nav(n.link.startsWith('/') ? n.link : '/');
  };

  const row = (n: Note) => {
    const b = BADGE[n.type];
    return (
      <button
        key={n.id}
        className="card row"
        onClick={() => open(n)}
        style={{ border: 0, textAlign: 'left', width: '100%', gap: 12, padding: 12, background: n.read ? 'rgba(255,253,249,0.6)' : 'var(--paper)', boxShadow: n.type === 'urgent' && !n.read ? 'inset 4px 0 0 #DC2626' : undefined }}
      >
        <span style={{ position: 'relative', display: 'inline-flex' }}>
          {n.actorId === 'memoo' ? (
            <span className="memoo-actor" aria-hidden="true">m</span>
          ) : (
            <Avatar member={memberById(n.actorId)} size={44} />
          )}
          <span className="icon-btn" style={{ position: 'absolute', right: -5, bottom: -5, width: 22, height: 22, background: b.bg, color: b.fg, border: '2px solid var(--paper)' }}>
            <Icon name={b.icon} size={12} stroke={2.4} />
          </span>
        </span>
        <span className="grow" style={{ fontSize: 14, lineHeight: 1.35, color: n.read ? 'var(--ink-soft)' : 'var(--ink)' }}>
          {n.text}
          <span className="small muted" style={{ display: 'block', marginTop: 2 }}>
            {shortTime(n.createdAt)}
          </span>
        </span>
        {n.image && <img src={n.image} alt="" style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover' }} loading="lazy" />}
        {!n.read && <span className="badge-dot" aria-label="New" />}
      </button>
    );
  };

  return (
    <main className="screen">
      <header className="topbar">
        <BackButton />
        <h1>Notifications</h1>
        {notes.some((n) => !n.read) && (
          <button className="btn btn-ghost" style={{ height: 38, fontSize: 13, color: 'var(--teal)', borderColor: 'transparent' }} onClick={() => markAllNotesRead(me.uid, notes).catch((e) => toast(errorText(e)))}>
            Mark all read
          </button>
        )}
      </header>
      <div className="chips">
        {(['all', 'mentions', 'games'] as Filter[]).map((f) => (
          <button key={f} className={`chip${filter === f ? ' active' : ''}`} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : f === 'mentions' ? 'Mentions and comments' : 'Games'}
          </button>
        ))}
      </div>
      <div className="pad stack" style={{ gap: 8 }}>
        {shown.length === 0 && <Empty title="All caught up">New posts, reactions, comments and invitations appear here.</Empty>}
        {fresh.length > 0 && <div className="section-label">New</div>}
        {fresh.map(row)}
        {earlier.length > 0 && <div className="section-label">Earlier</div>}
        {earlier.map(row)}
      </div>
    </main>
  );
}
