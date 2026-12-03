import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar, FaceStack } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Bubbles } from '../components/Loader';
import { Sheet } from '../components/ui';
import { GAME_INFO, createGame, watchLeaderboard, watchOpenGames, watchRecentGames, type ScoreRow } from '../data/games';
import { errorText } from '../data/util';
import { monthKey } from '../lib/games';
import { shortTime } from '../lib/time';
import type { Game, GameType } from '../data/types';

const ORDER: GameType[] = ['chess', 'loto', 'morpion'];

export function GameGlyph({ type, size = 30 }: { type: GameType; size?: number }) {
  const c = GAME_INFO[type].color;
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

function statusLine(g: Game, me: string, name: (u: string) => string): string {
  if (g.status === 'waiting') return `Waiting · ${g.players.length}/${g.maxPlayers} · host ${g.hostId === me ? 'you' : name(g.hostId)}`;
  if (g.type === 'loto') return `${g.players.length} playing · ${((g.state.drawn as number[]) ?? []).length} numbers drawn`;
  if (g.type === 'chess') return `Move ${Math.ceil((((g.state.moves as string[]) ?? []).length + 1) / 2)}`;
  return 'Playing';
}

export function Games() {
  const me = useMe();
  const { memberById, members, toast } = useApp();
  const nav = useNavigate();
  const [open, setOpen] = useState<Game[] | null>(null);
  const [recent, setRecent] = useState<Game[]>([]);
  const [board, setBoard] = useState<ScoreRow[]>([]);
  const [newType, setNewType] = useState<GameType | null>(null);
  const [invite, setInvite] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const month = monthKey();
  const name = (u: string) => memberById(u)?.preferredName ?? 'someone';

  useEffect(() => watchOpenGames(setOpen, () => setOpen([])), []);
  useEffect(() => watchRecentGames(setRecent), []);
  useEffect(() => watchLeaderboard(month, setBoard), [month]);

  const start = async () => {
    if (!newType) return;
    setBusy(true);
    try {
      const id = await createGame(me.uid, newType, invite);
      setNewType(null);
      setInvite([]);
      nav(`/games/${id}`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const invitedMe = (open ?? []).filter((g) => g.status === 'waiting' && g.invited.includes(me.uid) && !g.players.includes(me.uid));
  const others = (open ?? []).filter((g) => !invitedMe.includes(g));
  const champion = board[0];

  return (
    <main className="screen" style={{ background: 'var(--ink)', color: '#F4F1EC', minHeight: '100dvh' }}>
      <header className="topbar" style={{ background: 'rgba(27,31,42,0.94)' }}>
        <div className="grow">
          <h1 style={{ flex: 'none', color: '#F4F1EC' }}>Games</h1>
          <div className="small" style={{ color: '#A9AEBB' }}>
            Live with your team, for fun points only
          </div>
        </div>
      </header>
      <div className="pad stack">
        {invitedMe.map((g) => (
          <Link key={g.id} to={`/games/${g.id}`} className="card row" style={{ background: 'var(--clay)', color: '#fff', textDecoration: 'none' }}>
            <GameGlyph type={g.type} />
            <div className="grow">
              <div style={{ fontWeight: 700 }}>{name(g.hostId)} invited you to {GAME_INFO[g.type].label}</div>
              <div className="small" style={{ color: '#FFE4D4' }}>
                {g.players.length}/{g.maxPlayers} players
              </div>
            </div>
            <span className="btn" style={{ background: '#fff', color: 'var(--clay)', height: 38 }}>
              Join
            </span>
          </Link>
        ))}

        <div className="section-label" style={{ color: '#A9AEBB' }}>
          <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: '#F87171', marginRight: 8 }} />
          Live now
        </div>
        {open === null && (
          <div className="row" style={{ justifyContent: 'center', padding: 16 }}>
            <Bubbles size={48} a="#34C3A0" b="#F0743E" tail label="Loading games" />
          </div>
        )}
        {open?.length === 0 && <div className="small" style={{ color: '#A9AEBB' }}>No game right now. Start one below.</div>}
        {others.map((g) => (
          <Link key={g.id} to={`/games/${g.id}`} className="card row" style={{ background: 'var(--ink-2)', color: '#F4F1EC', textDecoration: 'none' }}>
            <GameGlyph type={g.type} />
            <div className="grow" style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>
                {GAME_INFO[g.type].label}
                {g.type !== 'loto' && g.players.length === 2 ? ` · ${name(g.players[0])} vs ${name(g.players[1])}` : ''}
              </div>
              <div className="small ellipsis" style={{ color: '#A9AEBB' }}>
                {statusLine(g, me.uid, name)}
              </div>
            </div>
            <FaceStack members={g.players.slice(0, 3).map(memberById)} size={26} />
            <span className="small" style={{ fontWeight: 700, color: '#34C3A0' }}>
              {g.status === 'waiting' && !g.players.includes(me.uid) ? 'Join' : g.players.includes(me.uid) ? 'Open' : 'Watch'}
            </span>
          </Link>
        ))}

        <div className="section-label" style={{ color: '#A9AEBB' }}>
          Start a game
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          {ORDER.map((t) => (
            <button key={t} className="card stack" style={{ background: 'var(--ink-2)', color: '#F4F1EC', border: 0, textAlign: 'left', gap: 8 }} onClick={() => setNewType(t)}>
              <GameGlyph type={t} />
              <span style={{ fontWeight: 600 }}>{GAME_INFO[t].label}</span>
              <span className="small" style={{ color: '#A9AEBB' }}>
                {GAME_INFO[t].players}
              </span>
            </button>
          ))}
        </div>

        <div className="section-label" style={{ color: '#A9AEBB' }}>
          This month
        </div>
        <div className="card stack" style={{ background: 'var(--ink-2)', color: '#F4F1EC' }}>
          {champion ? (
            <div className="row">
              <Icon name="trophy" style={{ color: '#F59E0B' }} />
              <span className="grow">
                Champion: <b>{name(champion.uid)}</b>
              </span>
              <b>{champion.points} pts</b>
            </div>
          ) : (
            <span className="small" style={{ color: '#A9AEBB' }}>
              No points yet this month. Win a game to lead.
            </span>
          )}
          {board.slice(1, 5).map((r, i) => (
            <div key={r.uid} className="row small" style={{ color: '#D8DBE2' }}>
              <span style={{ width: 18 }}>{i + 2}</span>
              <Avatar member={memberById(r.uid)} size={24} />
              <span className="grow">{name(r.uid)}</span>
              <span>{r.points} pts</span>
            </div>
          ))}
        </div>

        {recent.length > 0 && (
          <>
            <div className="section-label" style={{ color: '#A9AEBB' }}>
              Recent results
            </div>
            <div className="stack" style={{ gap: 6 }}>
              {recent.slice(0, 6).map((g) => (
                <Link key={g.id} to={`/games/${g.id}`} className="row small" style={{ color: '#D8DBE2', textDecoration: 'none' }}>
                  <GameGlyph type={g.type} size={20} />
                  <span className="grow ellipsis">{g.winners.length ? `${g.winners.map(name).join(' & ')} won ${GAME_INFO[g.type].label}` : `${GAME_INFO[g.type].label}: ${g.result || 'ended'}`}</span>
                  <span style={{ color: '#A9AEBB' }}>{shortTime(g.updatedAt)}</span>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>

      <Sheet open={!!newType} onClose={() => !busy && setNewType(null)} title={newType ? `New ${GAME_INFO[newType].label} game` : ''}>
        <div className="stack" style={{ color: 'var(--ink)' }}>
          <span className="small muted">Invite people (optional). Anyone can also join from the lobby or watch.</span>
          <div className="list" style={{ background: 'var(--sand-2)', maxHeight: '42dvh', overflowY: 'auto' }}>
            {members
              .filter((m) => m.uid !== me.uid)
              .map((m) => {
                const on = invite.includes(m.uid);
                const full = newType ? invite.length >= GAME_INFO[newType].max - 1 && !on : false;
                return (
                  <button key={m.uid} className="list-item" disabled={full} aria-pressed={on} onClick={() => setInvite(on ? invite.filter((x) => x !== m.uid) : [...invite, m.uid])}>
                    <Avatar member={m} size={38} />
                    <span className="grow title">{m.preferredName}</span>
                    <span className="icon-btn" style={{ width: 26, height: 26, background: on ? 'var(--teal)' : 'transparent', border: on ? 0 : '2px solid var(--line-2)', color: '#fff' }}>
                      {on && <Icon name="check" size={14} stroke={3} />}
                    </span>
                  </button>
                );
              })}
          </div>
          <button className="btn btn-primary btn-lg btn-block" onClick={start} disabled={busy}>
            {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : invite.length ? `Start and invite ${invite.length}` : 'Start game'}
          </button>
        </div>
      </Sheet>
    </main>
  );
}
