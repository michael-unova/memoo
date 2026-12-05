import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar, FaceStack } from '../components/Avatar';
import { BadgeIcon } from '../components/Badges';
import { Icon } from '../components/Icon';
import { Bubbles, ListSkeleton } from '../components/Loader';
import { Segmented, Sheet, Toggle } from '../components/ui';
import { CHAMP_GAMES } from '../data/champions';
import { GAME_INFO, createGame, readFano, watchMyGames, watchOpenGames, watchRecentGames, type DominoOptions, type LudoOptions } from '../data/games';
import { errorText } from '../data/util';
import { current, readLudo } from '../lib/ludo';
import { current as domCurrent, readDominoes } from '../lib/dominoes';
import { shortTime } from '../lib/time';
import { weekEndsIn } from '../lib/games';
import { untilText } from '../lib/space';
import type { Game, GameType } from '../data/types';
import { NewFanoronaSheet } from './FanoronaLocal';
import { NewSecretSheet, ThemeIcon } from './Secret';
import { THEMES } from '../lib/secret';

export function GameGlyph({ type, size = 30 }: { type: GameType; size?: number }) {
  const c = GAME_INFO[type].color;
  if (type === 'ludo')
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <rect x="0" y="0" width="30" height="30" rx="8" fill="#D9443A" />
        <rect x="34" y="0" width="30" height="30" rx="8" fill="#1E9E6A" />
        <rect x="0" y="34" width="30" height="30" rx="8" fill="#2F6FD6" />
        <rect x="34" y="34" width="30" height="30" rx="8" fill="#E0A81E" />
        <rect x="20" y="20" width="24" height="24" rx="6" fill="#fff" />
        <circle cx="27" cy="27" r="2.4" fill="#1B1F2A" />
        <circle cx="32" cy="32" r="2.4" fill="#1B1F2A" />
        <circle cx="37" cy="37" r="2.4" fill="#1B1F2A" />
      </svg>
    );
  if (type === 'fanorona')
    return (
      <svg width={size * 1.6} height={size} viewBox="0 0 80 48" aria-hidden="true">
        <g stroke="#7A5A2E" strokeWidth="1.8">
          <path d="M6 6h68M6 24h68M6 42h68M6 6v36M23 6v36M40 6v36M57 6v36M74 6v36M6 6l34 36M40 6L6 42M40 6l34 36M74 6L40 42" />
        </g>
        <circle cx="6" cy="6" r="5.5" fill="#C2410C" />
        <circle cx="23" cy="6" r="5.5" fill="#C2410C" />
        <circle cx="57" cy="24" r="5.5" fill="#C2410C" />
        <circle cx="23" cy="24" r="5.5" fill="#0E7C66" />
        <circle cx="57" cy="42" r="5.5" fill="#0E7C66" />
        <circle cx="74" cy="42" r="5.5" fill="#0E7C66" />
      </svg>
    );
  if (type === 'dominoes')
    return (
      <svg width={size * 1.3} height={size} viewBox="0 0 52 40" aria-hidden="true">
        <g transform="rotate(-14 18 20)">
          <rect x="6" y="4" width="16" height="32" rx="4" fill="#FFFDF9" stroke="#1B1F2A" strokeWidth="1.5" />
          <line x1="8" y1="20" x2="20" y2="20" stroke="#1B1F2A" strokeWidth="1.2" />
          <circle cx="14" cy="12" r="2" fill="#1B1F2A" />
          <circle cx="10.5" cy="25" r="1.8" fill="#1B1F2A" />
          <circle cx="17.5" cy="31" r="1.8" fill="#1B1F2A" />
        </g>
        <g transform="rotate(12 36 20)">
          <rect x="28" y="4" width="16" height="32" rx="4" fill="#FFFDF9" stroke="#1B1F2A" strokeWidth="1.5" />
          <line x1="30" y1="20" x2="42" y2="20" stroke="#1B1F2A" strokeWidth="1.2" />
          <circle cx="32.5" cy="9" r="1.8" fill="#1B1F2A" />
          <circle cx="39.5" cy="15" r="1.8" fill="#1B1F2A" />
          <circle cx="32.5" cy="25" r="1.8" fill="#1B1F2A" />
          <circle cx="39.5" cy="25" r="1.8" fill="#1B1F2A" />
          <circle cx="32.5" cy="31" r="1.8" fill="#1B1F2A" />
          <circle cx="39.5" cy="31" r="1.8" fill="#1B1F2A" />
        </g>
      </svg>
    );
  if (type === 'chess')
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 21h8M9 18h6l1 3H8zM10 18l-1-6h6l-1 6M9 12c-2-1-2-4 0-5l1-3 2 2 2-2 1 3c2 1 2 4 0 5" />
      </svg>
    );
  if (type === 'loto')
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="3" />
        <circle cx="8" cy="8" r="1.5" />
        <circle cx="16" cy="8" r="1.5" />
        <circle cx="12" cy="12" r="1.5" />
        <circle cx="8" cy="16" r="1.5" />
        <circle cx="16" cy="16" r="1.5" />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
    </svg>
  );
}

function myGameLine(g: Game, me: string, name: (u: string) => string): { text: string; hot: boolean; action: string } {
  if (g.status === 'waiting') return { text: `Waiting for players · ${g.players.length}/${g.maxPlayers}`, hot: false, action: 'Open' };
  if (g.type === 'ludo') {
    const s = readLudo(g.state);
    if (s) {
      const turn = current(s);
      return turn === me ? { text: 'Your turn', hot: true, action: 'Play' } : { text: `${name(turn)}'s turn`, hot: false, action: 'Open' };
    }
  }
  if (g.type === 'dominoes') {
    const s = readDominoes(g.state);
    if (s) {
      if (s.between) return { text: `Round ${s.round} finished`, hot: false, action: 'Open' };
      const turn = domCurrent(s);
      return turn === me ? { text: 'Your turn', hot: true, action: 'Play' } : { text: `${name(turn)}'s turn`, hot: false, action: 'Open' };
    }
  }
  if (g.type === 'fanorona') {
    const s = readFano(g.state);
    if (s) {
      const turn = s.turn === 'a' ? s.a : s.b;
      return turn === me ? { text: 'Your move', hot: true, action: 'Play' } : { text: `${name(turn)} is thinking`, hot: false, action: 'Open' };
    }
  }
  return { text: 'Playing now', hot: false, action: 'Open' };
}

const TILES: { type: GameType; sub: string; bg: string; fg: string; isNew?: boolean }[] = [
  { type: 'ludo', sub: '2 to 4 players · teams', bg: 'var(--paper)', fg: 'var(--ink)', isNew: true },
  { type: 'fanorona', sub: "Madagascar's game", bg: '#E9D8B4', fg: '#3D2A10', isNew: true },
  { type: 'dominoes', sub: '2 to 4 · teams', bg: '#0A5E4D', fg: '#F4F1EC', isNew: true },
  { type: 'chess', sub: '2 players', bg: '#1B1F2A', fg: '#F4F1EC' },
  { type: 'loto', sub: '2 or more', bg: '#3B2A55', fg: '#F4F1EC' },
  { type: 'morpion', sub: '2 players · 1 min', bg: '#FCE7F3', fg: '#831843' },
];

export function Games() {
  const me = useMe();
  const { memberById, champions } = useApp();
  const nav = useNavigate();
  const [open, setOpen] = useState<Game[] | null>(null);
  const [mine, setMine] = useState<Game[]>([]);
  const [recent, setRecent] = useState<Game[]>([]);
  const [simple, setSimple] = useState<GameType | null>(null);
  const [ludo, setLudo] = useState(false);
  const [dom, setDom] = useState(false);
  const [secret, setSecret] = useState(false);
  const [fano, setFano] = useState(false);
  const [fanoMenu, setFanoMenu] = useState(false);
  const name = (u: string) => (u === me.uid ? 'You' : memberById(u)?.preferredName ?? 'someone');

  useEffect(() => watchOpenGames(setOpen, () => setOpen([])), []);
  useEffect(() => watchMyGames(me.uid, setMine), [me.uid]);
  useEffect(() => watchRecentGames(setRecent), []);

  const invitedMe = (open ?? []).filter((g) => g.status === 'waiting' && g.invited.includes(me.uid) && !g.players.includes(me.uid));
  const others = (open ?? []).filter((g) => !g.players.includes(me.uid) && !invitedMe.includes(g));
  const liveCount = (t: GameType) => (open ?? []).filter((g) => g.type === t && g.status === 'playing').length;
  const champs = CHAMP_GAMES.filter((g) => champions.winners[g]);

  const tapTile = (t: GameType) => {
    if (t === 'ludo') setLudo(true);
    else if (t === 'dominoes') setDom(true);
    else if (t === 'fanorona') setFanoMenu(true);
    else setSimple(t);
  };

  return (
    <main className="screen">
      <header className="topbar">
        <h1 className="grow" style={{ fontSize: 26 }}>
          Games
        </h1>
        <Link to="/games/champions" className="btn btn-dark" style={{ height: 44, borderRadius: 22, color: '#FBBF24', gap: 6, fontSize: 14 }}>
          <Icon name="trophy" size={18} /> Champions
        </Link>
      </header>
      <div className="pad stack">
        {invitedMe.map((g) => (
          <Link key={g.id} to={`/games/${g.id}`} className="card row invite-card">
            <span className="tile-icon">
              <GameGlyph type={g.type} size={28} />
            </span>
            <div className="grow" style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>{name(g.hostId)} invited you to {GAME_INFO[g.type].label}</div>
              <div className="small" style={{ opacity: 0.85 }}>
                {g.players.length}/{g.maxPlayers} players
              </div>
            </div>
            <span className="btn" style={{ background: '#fff', color: 'var(--clay)', height: 38 }}>
              Join
            </span>
          </Link>
        ))}

        {mine.length > 0 && (
          <section className="stack" style={{ gap: 8 }}>
            <span className="section-label" style={{ margin: '4px 4px 0' }}>
              Your games
            </span>
            {mine.map((g) => {
              const l = myGameLine(g, me.uid, name);
              const others = g.players.filter((u) => u !== me.uid);
              return (
                <Link key={g.id} to={`/games/${g.id}`} className="card row" style={{ textDecoration: 'none', color: 'inherit', padding: '10px 12px' }}>
                  <span className="tile-icon">
                    <GameGlyph type={g.type} size={26} />
                  </span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <b className="ellipsis" style={{ display: 'block', fontSize: 14 }}>
                      {GAME_INFO[g.type].label}
                      {others.length ? ` with ${others.map(name).join(', ')}` : ''}
                    </b>
                    <span className="small muted">{l.text}</span>
                  </span>
                  <span className={`pill-action${l.hot ? ' hot' : ''}`}>{l.action}</span>
                </Link>
              );
            })}
          </section>
        )}

        <div className="tiles">
          {TILES.map((t) => (
            <button key={t.type} className={`tile${t.type === 'morpion' ? ' wide' : ''}`} style={{ background: t.bg, color: t.fg }} onClick={() => tapTile(t.type)}>
              {t.isNew && <span className="tile-new">NEW</span>}
              <span className="tile-art">
                <GameGlyph type={t.type} size={t.type === 'morpion' ? 30 : 44} />
              </span>
              <span className="tile-name">{GAME_INFO[t.type].label}</span>
              <span className="tile-sub">{t.sub}</span>
              {liveCount(t.type) > 0 && <span className="tile-live">● {liveCount(t.type)} live</span>}
            </button>
          ))}
        </div>

        <button className="secret-tile" onClick={() => setSecret(true)}>
          <ThemeIcon t={THEMES.santa} size={44} />
          <span className="grow" style={{ textAlign: 'left', minWidth: 0 }}>
            <b style={{ display: 'block', fontSize: 16 }}>Secret friend</b>
            <span className="small" style={{ opacity: 0.85 }}>Secret Santa, Women's Day, Kindness Week…</span>
          </span>
          <span className="pill-action hot">Start</span>
        </button>

        <Link to="/games/champions" className="card champs-strip">
          <span className="grow stack" style={{ gap: 8, minWidth: 0 }}>
            <span className="small" style={{ fontWeight: 700, color: 'var(--muted)', letterSpacing: 0.4 }}>
              CHAMPIONS · this week ends in {untilText(weekEndsIn())}
            </span>
            {champs.length ? (
              <span className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
                {champs.map((g) => {
                  const w = champions.winners[g]!;
                  return (
                    <span key={g} className="row" style={{ gap: 6, fontSize: 13, fontWeight: 700 }}>
                      <Avatar member={memberById(w.uid)} size={28} badge={false} />
                      {name(w.uid)}
                      <BadgeIcon kind={g} size={16} />
                    </span>
                  );
                })}
              </span>
            ) : (
              <span style={{ fontSize: 14 }}>Win Ludo, Fanorona or chess games this week to wear a badge next week.</span>
            )}
          </span>
          <Icon name="chevron" size={18} style={{ color: 'var(--faint)' }} />
        </Link>

        <section className="stack" style={{ gap: 8 }}>
          <span className="section-label" style={{ margin: '4px 4px 0' }}>
            <span className="live-dot" /> Live now
          </span>
          {open === null && <ListSkeleton rows={2} />}
          {open && others.length === 0 && <span className="small muted" style={{ padding: '0 4px' }}>No other game right now. Start one above.</span>}
          {others.map((g) => (
            <Link key={g.id} to={`/games/${g.id}`} className="card row" style={{ textDecoration: 'none', color: 'inherit', padding: '10px 12px' }}>
              <span className="tile-icon">
                <GameGlyph type={g.type} size={26} />
              </span>
              <span className="grow" style={{ minWidth: 0 }}>
                <b className="ellipsis" style={{ display: 'block', fontSize: 14 }}>
                  {GAME_INFO[g.type].label}
                </b>
                <span className="small muted ellipsis" style={{ display: 'block' }}>
                  {g.status === 'waiting' ? `Waiting · ${g.players.length}/${g.maxPlayers} · host ${name(g.hostId)}` : g.players.map(name).join(', ')}
                </span>
              </span>
              <FaceStack members={g.players.slice(0, 3).map(memberById)} size={24} />
              <span className="pill-action">{g.status === 'waiting' ? 'Join' : 'Watch'}</span>
            </Link>
          ))}
        </section>

        {recent.length > 0 && (
          <section className="stack" style={{ gap: 6 }}>
            <span className="section-label" style={{ margin: '4px 4px 2px' }}>
              Recent results
            </span>
            {recent.slice(0, 6).map((g) => (
              <Link key={g.id} to={`/games/${g.id}`} className="row small" style={{ color: 'var(--ink-soft)', textDecoration: 'none', padding: '4px' }}>
                <GameGlyph type={g.type} size={18} />
                <span className="grow ellipsis">{g.winners.length ? `${g.winners.map(name).join(' & ')} won ${GAME_INFO[g.type].label}` : `${GAME_INFO[g.type].label}: ${g.result === 'Cancelled by the host' ? 'cancelled' : 'draw'}`}</span>
                <span className="muted">{shortTime(g.updatedAt)}</span>
              </Link>
            ))}
          </section>
        )}
      </div>

      <NewLudoSheet open={ludo} onClose={() => setLudo(false)} />
      <NewDominoesSheet open={dom} onClose={() => setDom(false)} />
      <NewSecretSheet open={secret} onClose={() => setSecret(false)} />
      <NewFanoronaSheet open={fano} onClose={() => setFano(false)} />
      <Sheet open={fanoMenu} onClose={() => setFanoMenu(false)} title="Fanorona">
        <div className="list" style={{ background: 'var(--sand-2)' }}>
          <button className="list-item" onClick={() => (setFanoMenu(false), setFano(true))}>
            <span className="icon-btn" style={{ background: 'var(--teal-soft)', color: 'var(--teal)' }}>
              <Icon name="users" />
            </span>
            <span className="grow">
              <span className="title" style={{ display: 'block' }}>
                Challenge a colleague
              </span>
              <span className="sub">Live, or move between calls</span>
            </span>
          </button>
          <button className="list-item" onClick={() => (setFanoMenu(false), nav('/games/fanorona/practice'))}>
            <span className="icon-btn" style={{ background: '#E9D8B4', color: '#7A5A2E' }}>
              <Icon name="game" />
            </span>
            <span className="grow">
              <span className="title" style={{ display: 'block' }}>
                Practice vs the bot
              </span>
              <span className="sub">Easy or normal, nothing is saved</span>
            </span>
          </button>
          <button className="list-item" onClick={() => (setFanoMenu(false), nav('/games/fanorona/learn'))}>
            <span className="icon-btn" style={{ background: 'var(--clay-soft)', color: 'var(--clay)' }}>
              <Icon name="info" />
            </span>
            <span className="grow">
              <span className="title" style={{ display: 'block' }}>
                Learn in 1 minute
              </span>
              <span className="sub">The 4 rules with pictures</span>
            </span>
          </button>
        </div>
      </Sheet>
      <SimpleGameSheet type={simple} onClose={() => setSimple(null)} />
    </main>
  );
}

function PeoplePicker({ picked, max, onChange }: { picked: string[]; max: number; onChange: (v: string[]) => void }) {
  const me = useMe();
  const { members } = useApp();
  const [q, setQ] = useState('');
  const shown = members.filter((m) => m.uid !== me.uid && m.preferredName.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 60);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <input className="input" placeholder="Search a colleague" aria-label="Search a colleague" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="list" style={{ background: 'var(--sand-2)', maxHeight: '30dvh', overflowY: 'auto' }}>
        {shown.map((m) => {
          const on = picked.includes(m.uid);
          const full = picked.length >= max && !on;
          return (
            <button key={m.uid} className="list-item" style={{ minHeight: 54 }} disabled={full} aria-pressed={on} onClick={() => onChange(on ? picked.filter((x) => x !== m.uid) : [...picked, m.uid])}>
              <Avatar member={m} size={36} />
              <span className="grow title">{m.preferredName}</span>
              <span className={`check${on ? ' on' : ''}`} />
            </button>
          );
        })}
        {shown.length === 0 && <div className="small muted" style={{ padding: 14 }}>Nobody found.</div>}
      </div>
    </div>
  );
}

function NewLudoSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useMe();
  const { toast } = useApp();
  const nav = useNavigate();
  const [length, setLength] = useState<'quick' | 'classic'>('quick');
  const [players, setPlayers] = useState<'2' | '3' | '4' | 'teams'>('4');
  const [pace, setPace] = useState<'live' | 'async'>('live');
  const [watchers, setWatchers] = useState(true);
  const [invite, setInvite] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const seats = players === 'teams' ? 4 : Number(players);

  useEffect(() => {
    if (invite.length > seats - 1) setInvite(invite.slice(0, seats - 1));
  }, [seats, invite]);

  const start = async () => {
    setBusy(true);
    try {
      const opts: LudoOptions = { tokensPer: length === 'quick' ? 2 : 4, players: seats as 2 | 3 | 4, teams: players === 'teams', pace, watchers };
      const id = await createGame(me.uid, 'ludo', invite, opts);
      onClose();
      setInvite([]);
      nav(`/games/${id}`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title="New Ludo game">
      <div className="stack" style={{ gap: 12 }}>
        <span className="field-label">LENGTH</span>
        <Segmented
          label="Length"
          value={length}
          onChange={setLength}
          options={[
            { value: 'quick', label: <span className="seg-2">Quick<small>2 tokens · ~8 min</small></span> },
            { value: 'classic', label: <span className="seg-2">Classic<small>4 tokens · ~25 min</small></span> },
          ]}
        />
        <span className="field-label">PLAYERS</span>
        <Segmented
          label="Players"
          value={players}
          onChange={setPlayers}
          options={[
            { value: '2', label: '2' },
            { value: '3', label: '3' },
            { value: '4', label: '4' },
            { value: 'teams', label: <span className="seg-2">2 vs 2<small>teams</small></span> },
          ]}
        />
        <span className="field-label">HOW WE PLAY</span>
        <Segmented
          label="How we play"
          value={pace}
          onChange={setPace}
          options={[
            { value: 'live', label: <span className="seg-2">Live now<small>20 s per turn</small></span> },
            { value: 'async', label: <span className="seg-2">Between calls<small>move when you can</small></span> },
          ]}
        />
        <span className="field-label">INVITE ({invite.length}/{seats - 1})</span>
        <PeoplePicker picked={invite} max={seats - 1} onChange={setInvite} />
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Colleagues can watch and chat</span>
          <Toggle on={watchers} onChange={setWatchers} label="Colleagues can watch and chat" />
        </div>
        <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={start}>
          {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : invite.length ? `Send ${invite.length} invite${invite.length > 1 ? 's' : ''}` : 'Open a game anyone can join'}
        </button>
      </div>
    </Sheet>
  );
}

function SimpleGameSheet({ type, onClose }: { type: GameType | null; onClose: () => void }) {
  const me = useMe();
  const { toast } = useApp();
  const nav = useNavigate();
  const [invite, setInvite] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  if (!type) return null;
  const max = GAME_INFO[type].max - 1;
  const start = async () => {
    setBusy(true);
    try {
      const id = await createGame(me.uid, type, invite);
      onClose();
      setInvite([]);
      nav(`/games/${id}`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open onClose={() => !busy && onClose()} title={`New ${GAME_INFO[type].label} game`}>
      <div className="stack">
        <span className="small muted">Invite people (optional). Anyone can also join from the lobby or watch.</span>
        <PeoplePicker picked={invite} max={max} onChange={setInvite} />
        <button className="btn btn-primary btn-lg btn-block" onClick={start} disabled={busy}>
          {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : invite.length ? `Start and invite ${invite.length}` : 'Start game'}
        </button>
      </div>
    </Sheet>
  );
}


function NewDominoesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useMe();
  const { toast } = useApp();
  const nav = useNavigate();
  const [players, setPlayers] = useState<'2' | '3' | '4' | 'teams'>('teams');
  const [length, setLength] = useState<'quick' | 'classic'>('classic');
  const [pace, setPace] = useState<'live' | 'async'>('live');
  const [watchers, setWatchers] = useState(true);
  const [invite, setInvite] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const seats = players === 'teams' ? 4 : Number(players);

  useEffect(() => {
    if (invite.length > seats - 1) setInvite(invite.slice(0, seats - 1));
  }, [seats, invite]);

  const start = async () => {
    setBusy(true);
    try {
      const opts: DominoOptions = { players: seats as 2 | 3 | 4, teams: players === 'teams', quick: length === 'quick', pace, watchers, partner: players === 'teams' ? (invite[0] ?? null) : null };
      const id = await createGame(me.uid, 'dominoes', invite, opts);
      onClose();
      setInvite([]);
      nav(`/games/${id}`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title="New dominoes game">
      <div className="stack" style={{ gap: 12 }}>
        <span className="field-label">PLAYERS</span>
        <Segmented
          label="Players"
          value={players}
          onChange={setPlayers}
          options={[
            { value: '2', label: '2' },
            { value: '3', label: '3' },
            { value: '4', label: '4' },
            { value: 'teams', label: <span className="seg-2">2 vs 2<small>teams</small></span> },
          ]}
        />
        <span className="field-label">LENGTH</span>
        <Segmented
          label="Length"
          value={length}
          onChange={setLength}
          options={[
            { value: 'quick', label: <span className="seg-2">Quick<small>1 round · ~6 min</small></span> },
            { value: 'classic', label: <span className="seg-2">Classic<small>first to 100</small></span> },
          ]}
        />
        <span className="field-label">HOW WE PLAY</span>
        <Segmented
          label="How we play"
          value={pace}
          onChange={setPace}
          options={[
            { value: 'live', label: <span className="seg-2">Live now<small>20 s per turn</small></span> },
            { value: 'async', label: <span className="seg-2">Between calls<small>move when you can</small></span> },
          ]}
        />
        <span className="field-label">
          INVITE ({invite.length}/{seats - 1}){players === 'teams' ? ' · the first person you pick is your partner' : ''}
        </span>
        <PeoplePicker picked={invite} max={seats - 1} onChange={setInvite} />
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Colleagues can watch and chat</span>
          <Toggle on={watchers} onChange={setWatchers} label="Colleagues can watch and chat" />
        </div>
        <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={start}>
          {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : invite.length ? `Send ${invite.length} invite${invite.length > 1 ? 's' : ''}` : 'Open a game anyone can join'}
        </button>
      </div>
    </Sheet>
  );
}
