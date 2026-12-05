import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { useAsk } from '../components/Dialog';
import { FANO_COLORS, FanoronaBoard } from '../components/FanoronaBoard';
import { Icon } from '../components/Icon';
import { Bubbles } from '../components/Loader';
import { Dice, LudoBoard } from '../components/LudoBoard';
import { DominoHand, DominoTable, SmallTiles, TileBacks } from '../components/DominoBoard';
import { BackButton, Bar, Sheet } from '../components/ui';
import { CHAMP_TITLE, startWatching, watchWatchers, watchWeek, type ChampGame, type WeekRow } from '../data/champions';
import { sendText } from '../data/chat';
import {
  fanoClaimTime,
  fanoEndChain,
  fanoMove,
  inviteToGame,
  joinGame,
  leaveGame,
  ludoAutoplay,
  ludoMove,
  ludoRoll,
  readFano,
  rematch,
  domAutoplay,
  domDraw,
  domNextRound,
  domPlay,
  sendGameChat,
  startLudo,
  watchGameChat,
} from '../data/games';
import { errorText } from '../data/util';
import { LIVE_MOVE_MS, count, legalMoves as fanoLegal, movablePieces, type FMove, type Side } from '../lib/fanorona';
import { weekKey } from '../lib/games';
import { HOME, LIVE_TURN_MS, LUDO_COLORS, current, legalMoves, ludoPoints, progress, readLudo, type LudoState } from '../lib/ludo';
import type { Game, GameChatMessage } from '../data/types';
import { LIVE_TURN_MS as DOM_TURN_MS, TARGET, current as domCurrent, fits, handPips, playable as domPlayable, readDominoes, sideOf, type DomState } from '../lib/dominoes';

export const QUICK_REACTIONS = ['Haha', 'Nice!', 'Oops', 'Hurry up', 'GG'];

function useNow(ms = 500): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

/* Shared room parts */

function RoomHeader({ title, sub, game }: { title: string; sub: string; game: Game }) {
  const me = useMe();
  const [watching, setWatching] = useState(0);
  const inGame = game.players.includes(me.uid);
  useEffect(() => watchWatchers(game.id, setWatching), [game.id]);
  useEffect(() => (!inGame && game.status !== 'finished' ? startWatching(game.id, me.uid) : undefined), [game.id, me.uid, inGame, game.status]);
  return (
    <header className="topbar">
      <BackButton to="/games" />
      <div className="grow">
        <h1 style={{ fontSize: 19 }}>{title}</h1>
        <div className="small muted ellipsis">{sub}</div>
      </div>
      {watching > 0 && (
        <span className="pill-chip">
          <Icon name="eye" size={15} /> {watching} watching
        </span>
      )}
    </header>
  );
}

function ChatLine({ gameId, canTalk, reactions = QUICK_REACTIONS }: { gameId: string; canTalk: boolean; reactions?: string[] }) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const [msgs, setMsgs] = useState<GameChatMessage[]>([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [pop, setPop] = useState<GameChatMessage | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef<string | null>(null);
  useEffect(() => watchGameChat(gameId, setMsgs), [gameId]);
  useEffect(() => {
    const last = msgs[msgs.length - 1];
    if (!last) return;
    if (seen.current && last.id !== seen.current && Date.now() - (last.createdAt ?? 0) < 15000) {
      setPop(last);
      const t = window.setTimeout(() => setPop(null), 2600);
      seen.current = last.id;
      return () => window.clearTimeout(t);
    }
    seen.current = last.id;
  }, [msgs]);
  useEffect(() => {
    if (open && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [open, msgs.length]);
  const name = (u: string) => (u === me.uid ? 'You' : memberById(u)?.preferredName ?? 'Someone');
  const send = (t: string) => {
    const v = t.trim();
    if (!v) return;
    sendGameChat(gameId, me.uid, v).catch((e) => toast(errorText(e)));
  };
  const last = msgs[msgs.length - 1];
  return (
    <>
      {pop && pop.senderId !== me.uid && (
        <div className="reaction-pop" role="status">
          <b>{name(pop.senderId)}</b> {pop.text}
        </div>
      )}
      {canTalk && (
        <div className="quick-reacts" aria-label="Quick reactions">
          {reactions.map((r) => (
            <button key={r} className="chip" onClick={() => send(r)}>
              {r}
            </button>
          ))}
        </div>
      )}
      <button className="chat-peek" onClick={() => setOpen(true)}>
        <Icon name="chat" size={18} />
        <span className="grow ellipsis" style={{ textAlign: 'left' }}>
          {last ? (
            <>
              <b>{name(last.senderId)}</b> {last.text}
            </>
          ) : (
            'Room chat: players and watchers'
          )}
        </span>
        {msgs.length > 0 && <span className="small muted">{msgs.length}</span>}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Room chat">
        <div className="stack" style={{ gap: 10 }}>
          <div ref={box} className="stack" style={{ gap: 8, maxHeight: '46dvh', overflowY: 'auto' }}>
            {msgs.length === 0 && <span className="small muted">Say something to the room.</span>}
            {msgs.map((m) => (
              <span key={m.id} style={{ fontSize: 14, lineHeight: 1.4, overflowWrap: 'anywhere' }}>
                <b style={{ color: m.senderId === me.uid ? 'var(--teal)' : 'var(--clay)' }}>{name(m.senderId)}</b> {m.text}
              </span>
            ))}
          </div>
          <div className="row">
            <input
              className="input grow"
              placeholder="Message the room"
              aria-label="Message the room"
              maxLength={500}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  send(text);
                  setText('');
                }
              }}
            />
            <button
              className="icon-btn"
              style={{ background: 'var(--teal)', color: '#fff' }}
              aria-label="Send"
              onClick={() => {
                send(text);
                setText('');
              }}
            >
              <Icon name="send" size={18} />
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}

function InviteSheet({ game, open, onClose }: { game: Game; open: boolean; onClose: () => void }) {
  const { members, toast } = useApp();
  return (
    <Sheet open={open} onClose={onClose} title="Invite people">
      <div className="list" style={{ background: 'var(--sand-2)' }}>
        {members
          .filter((m) => !game.players.includes(m.uid))
          .map((m) => (
            <div key={m.uid} className="list-item">
              <Avatar member={m} size={38} />
              <span className="grow title">{m.preferredName}</span>
              <button
                className="btn btn-primary"
                style={{ height: 36 }}
                disabled={game.invited.includes(m.uid)}
                onClick={() => inviteToGame(game.id, [m.uid]).then(() => toast(`${m.preferredName} was invited`)).catch((e) => toast(errorText(e)))}
              >
                {game.invited.includes(m.uid) ? 'Invited' : 'Invite'}
              </button>
            </div>
          ))}
      </div>
    </Sheet>
  );
}

function WaitingRoom({ game, children }: { game: Game; children?: ReactNode }) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const ask = useAsk();
  const [inviting, setInviting] = useState(false);
  const [busy, setBusy] = useState(false);
  const inGame = game.players.includes(me.uid);
  const canJoin = !inGame && game.players.length < game.maxPlayers;
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const seats = Array.from({ length: game.maxPlayers }, (_, i) => game.players[i] ?? null);
  return (
    <div className="card stack">
      <div className="row">
        <Bubbles size={40} tail />
        <div className="grow">
          <div style={{ fontWeight: 700 }}>
            {game.players.length} of {game.maxPlayers} players
          </div>
          <div className="small muted">{game.players.length < game.maxPlayers ? 'Starts as soon as every seat is taken' : 'Starting…'}</div>
        </div>
      </div>
      <div className="seats">
        {seats.map((u, i) => (
          <div key={i} className="seat">
            {u ? <Avatar member={memberById(u)} size={48} /> : <span className="seat-empty">{i + 1}</span>}
            <span className="small ellipsis">{u ? (u === me.uid ? 'You' : memberById(u)?.preferredName ?? 'Player') : 'Free seat'}</span>
          </div>
        ))}
      </div>
      {children}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {canJoin && (
          <button className="btn btn-primary grow" disabled={busy} onClick={() => act(() => joinGame(game.id, me.uid))}>
            Join game
          </button>
        )}
        {inGame && (
          <button className="btn btn-soft grow" onClick={() => setInviting(true)}>
            <Icon name="users" size={18} /> Invite
          </button>
        )}
        {game.type === 'ludo' && game.hostId === me.uid && game.players.length >= 2 && game.players.length < game.maxPlayers && (
          <button className="btn btn-clay grow" disabled={busy} onClick={() => act(() => startLudo(game.id, me.uid))}>
            Start with {game.players.length}
          </button>
        )}
        {inGame && (
          <button
            className="btn btn-danger grow"
            disabled={busy}
            onClick={async () => (await ask(game.hostId === me.uid ? 'Cancel this game?' : 'Leave this game?', game.hostId === me.uid ? 'Cancel game' : 'Leave')) && act(() => leaveGame(game.id, me.uid))}
          >
            {game.hostId === me.uid ? 'Cancel' : 'Leave'}
          </button>
        )}
      </div>
      <InviteSheet game={game} open={inviting} onClose={() => setInviting(false)} />
    </div>
  );
}

function ShareSheet({ open, onClose, text }: { open: boolean; onClose: () => void; text: string }) {
  const me = useMe();
  const { conversations, toast } = useApp();
  const groups = conversations.filter((c) => c.type === 'group');
  return (
    <Sheet open={open} onClose={onClose} title="Share the result">
      {groups.length === 0 ? (
        <p className="small muted">Join or create a group chat to share results.</p>
      ) : (
        <div className="list" style={{ background: 'var(--sand-2)' }}>
          {groups.map((g) => (
            <button
              key={g.id}
              className="list-item"
              onClick={() =>
                sendText(g.id, me.uid, text)
                  .then(() => {
                    toast(`Shared in ${g.name}`);
                    onClose();
                  })
                  .catch((e) => toast(errorText(e)))
              }
            >
              <Avatar name={g.name} photoURL={g.photoURL} size={40} />
              <span className="grow title">{g.name}</span>
              <Icon name="send" size={18} />
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

function WeekLine({ game, kind }: { game: Game; kind: ChampGame }) {
  const me = useMe();
  const { memberById } = useApp();
  const [rows, setRows] = useState<WeekRow[]>([]);
  useEffect(() => watchWeek(weekKey(), kind, setRows), [kind]);
  if (!game.players.includes(me.uid)) return null;
  const i = rows.findIndex((r) => r.uid === me.uid);
  const leader = rows[0];
  let text = 'Win games this week to take the crown.';
  if (i === 0) text = `You lead the ${CHAMP_TITLE[kind].game} ranking this week with ${rows[0].points} pts. Keep it until Saturday 23:59!`;
  else if (i > 0 && leader) text = `${i + 1}${i === 1 ? 'nd' : i === 2 ? 'rd' : 'th'} this week, ${leader.points - rows[i].points} pt${leader.points - rows[i].points === 1 ? '' : 's'} behind ${memberById(leader.uid)?.preferredName ?? 'the leader'}.`;
  return (
    <div className="week-line">
      <span className="badge-dark">
        <Icon name="trophy" size={20} />
      </span>
      <span className="grow">
        <b>{text}</b>
        <span className="small" style={{ display: 'block', color: '#B9BDC8' }}>
          The weekly winner wears the {CHAMP_TITLE[kind].title} badge all next week.
        </span>
      </span>
    </div>
  );
}

/* Ludo */

export function LudoRoom({ game }: { game: Game }) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const nav = useNavigate();
  const ask = useAsk();
  const now = useNow(500);
  const [busy, setBusy] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [sharing, setSharing] = useState(false);
  const autoKey = useRef('');
  const state = useMemo(() => (game.status === 'waiting' ? null : readLudo(game.state)), [game.state, game.status]);
  const setup = (game.state.setup ?? {}) as Record<string, unknown>;
  const inGame = game.players.includes(me.uid);
  const name = useCallback((u: string) => (u === me.uid ? 'You' : memberById(u)?.preferredName ?? 'Player'), [me.uid, memberById]);
  const sub = `${setup.tokensPer === 2 ? 'Quick' : 'Classic'} · ${setup.teams ? '2 vs 2' : `${game.maxPlayers} players`} · ${setup.pace === 'async' ? 'Between calls' : 'Live'}`;

  const myTurn = !!state && game.status === 'playing' && current(state) === me.uid && !state.left.includes(me.uid);
  const movable = myTurn && state && state.dice != null ? legalMoves(state, me.uid, state.dice) : [];

  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      setBusy(true);
      try {
        await fn();
      } catch (e) {
        toast(errorText(e));
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );

  const roll = () => {
    if (busy || !myTurn || state?.dice != null) return;
    setRolling(true);
    window.setTimeout(() => setRolling(false), 450);
    void act(() => ludoRoll(game.id, me.uid));
  };

  // One possible move: play it for the player after a short pause.
  useEffect(() => {
    if (!state || !myTurn || state.dice == null || movable.length !== 1 || busy) return;
    const t = window.setTimeout(() => void act(() => ludoMove(game.id, me.uid, movable[0])), 700);
    return () => window.clearTimeout(t);
  }, [state, myTurn, movable, busy, act, game.id, me.uid]);

  // Live games keep moving: when someone's time is up, any player's phone plays for them.
  useEffect(() => {
    if (!state || game.status !== 'playing' || state.pace !== 'live' || !inGame) return;
    const late = now - state.turnStartedAt > LIVE_TURN_MS + 1500;
    const key = `${state.turn}:${state.turnStartedAt}`;
    if (late && autoKey.current !== key) {
      autoKey.current = key;
      ludoAutoplay(game.id, me.uid).catch(() => undefined);
    }
  }, [now, state, game.status, game.id, inGame, me.uid]);

  if (game.status === 'waiting' || !state) {
    return (
      <main className="screen no-nav">
        <RoomHeader title="Ludo" sub={sub} game={game} />
        <div className="pad stack">
          <WaitingRoom game={game}>
            {setup.teams === true && <div className="small muted">Teams: seats 1 and 3 play against seats 2 and 4. Partners never capture each other.</div>}
          </WaitingRoom>
          <ChatLine gameId={game.id} canTalk />
        </div>
      </main>
    );
  }

  const turnUid = current(state);
  const left = Math.min(LIVE_TURN_MS / 1000, Math.max(0, Math.ceil((LIVE_TURN_MS - (now - state.turnStartedAt)) / 1000)));
  const hidden = !state.watchers && !inGame;
  const roller = state.lastRoll ? name(state.lastRoll.uid) : '';
  let line = '';
  if (game.status === 'finished') line = '';
  else if (myTurn && state.dice == null) line = state.note === 'no-move' && state.lastRoll?.uid !== me.uid ? `${roller} rolled ${state.lastRoll?.value}: no move. Your turn!` : 'Your turn: tap the dice to roll';
  else if (myTurn) line = movable.length > 1 ? 'Tap a glowing token. Its landing spot is shown first.' : 'Moving your token…';
  else if (state.note === 'no-move' && state.lastRoll) line = `${roller} rolled ${state.lastRoll.value}: no move`;
  else if (state.note === 'three-sixes' && state.lastRoll) line = `${roller} rolled three 6s: turn lost`;
  else if (state.note === 'capture' && state.lastMove) line = `${name(state.lastMove.uid)} captured ${state.lastMove.captured.map((c) => name(c.uid)).join(' and ')}!`;
  else line = `${name(turnUid)} ${state.dice != null ? `rolled ${state.dice}` : 'is rolling'}`;

  const diceValue = myTurn ? state.dice : state.lastRoll?.value ?? null;

  return (
    <main className="screen no-nav ludo-room">
      <RoomHeader title="Ludo" sub={sub} game={game} />
      <div className="pad stack" style={{ gap: 10 }}>
        <div className="ludo-players">
          {state.order.map((u) => {
            const color = LUDO_COLORS[state.colors[u]];
            const done = (state.tokens[u] ?? []).filter((p) => p >= HOME).length;
            const isTurn = game.status === 'playing' && u === turnUid;
            const rank = state.ranking.indexOf(u);
            const status = state.left.includes(u) ? 'Left' : rank >= 0 ? `${rank + 1}${rank === 0 ? 'st' : rank === 1 ? 'nd' : rank === 2 ? 'rd' : 'th'}` : state.finished.includes(u) ? 'Finished' : isTurn ? (u === me.uid ? 'Your turn' : 'Playing') : `${done}/${state.tokensPer} home`;
            return (
              <div key={u} className={`ludo-player${isTurn ? ' turn' : ''}`} style={{ ['--pc' as string]: color.main }}>
                <span style={{ borderRadius: '50%', boxShadow: `0 0 0 2.5px ${color.main}`, display: 'inline-flex' }}>
                  <Avatar member={memberById(u)} size={30} badge={false} />
                </span>
                <span style={{ minWidth: 0, maxWidth: '100%', textAlign: 'center' }}>
                  <span className="ellipsis" style={{ display: 'block', fontSize: 12, fontWeight: 700 }}>
                    {u === me.uid ? 'You' : (memberById(u)?.preferredName ?? 'Player').split(' ')[0]}
                  </span>
                  <span className="ellipsis" style={{ display: 'block', fontSize: 10, color: isTurn ? color.main : 'var(--muted)', fontWeight: isTurn ? 700 : 500 }}>
                    {status}
                  </span>
                </span>
              </div>
            );
          })}
        </div>

        {hidden ? (
          <div className="card small muted" style={{ textAlign: 'center' }}>
            This is a private game: only the players can watch the board.
          </div>
        ) : (
          <div className="board-wrap">
            <LudoBoard state={state} me={me.uid} names={(u) => memberById(u)?.preferredName ?? 'Player'} movable={movable} busy={busy} onToken={(t) => act(() => ludoMove(game.id, me.uid, t))} />
          </div>
        )}

        {game.status === 'finished' ? (
          <LudoResult game={game} state={state} name={name} onShare={() => setSharing(true)} onRematch={() => act(async () => nav(`/games/${await rematch(game, me.uid)}`))} busy={busy} />
        ) : (
          <div className={`dice-panel${myTurn ? ' mine' : ''}`}>
            <button className="dice-btn" onClick={roll} disabled={!myTurn || state.dice != null || busy} aria-label={myTurn && state.dice == null ? 'Roll the dice' : 'Dice'}>
              <Dice value={rolling ? null : diceValue} rolling={rolling} />
            </button>
            <span className="grow" style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 700, fontSize: 15 }}>{myTurn ? (state.dice != null ? `You rolled ${state.dice}` : 'Your turn') : `${name(turnUid)}'s turn`}</span>
              <span className="small muted" style={{ display: 'block' }}>
                {line}
              </span>
            </span>
            {state.pace === 'live' ? (
              <span className="turn-clock" style={{ color: left <= 5 ? 'var(--red)' : 'var(--clay)' }}>
                0:{String(left).padStart(2, '0')}
              </span>
            ) : (
              <span className="small muted" style={{ textAlign: 'right', width: 70 }}>
                We notify on each turn
              </span>
            )}
          </div>
        )}

        <ChatLine gameId={game.id} canTalk={inGame || state.watchers} />

        {game.status === 'playing' && inGame && !state.left.includes(me.uid) && (
          <button className="btn btn-ghost btn-block" onClick={async () => (await ask('Leave this game? The others keep playing without you.', 'Leave')) && act(() => leaveGame(game.id, me.uid))}>
            Leave game
          </button>
        )}
      </div>
      <ShareSheet
        open={sharing}
        onClose={() => setSharing(false)}
        text={`Ludo result: ${state.ranking.map((u, i) => `${i + 1}. ${u === me.uid ? me.preferredName : memberById(u)?.preferredName ?? 'Player'}`).join(', ')} 🎲`}
      />
    </main>
  );
}

function LudoResult({ game, state, name, onShare, onRematch, busy }: { game: Game; state: LudoState; name: (u: string) => string; onShare: () => void; onRematch: () => void; busy: boolean }) {
  const me = useMe();
  const { memberById } = useApp();
  const pts = ludoPoints(state);
  const won = game.winners.includes(me.uid);
  const inGame = game.players.includes(me.uid);
  const m = state.moment;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className={`result-hero${won ? ' won' : ''}`}>
        {won && <div className="confetti small" aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <span key={i} style={{ left: `${(i * 41) % 100}%`, animationDelay: `${(i % 5) * 0.3}s`, background: ['#D9443A', '#E0A81E', '#1E9E6A', '#2F6FD6'][i % 4] }} />)}</div>}
        <span className="result-title">{won ? (state.teams ? 'Your team won!' : 'You won!') : inGame ? 'Game over' : `${game.winners.map(name).join(' & ')} won`}</span>
        <span className="small muted">Ludo · {state.order.length} players</span>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        {state.ranking.map((u, i) => (
          <div key={u} className={`rank-row${u === me.uid ? ' me' : ''}`}>
            <span className="rank-n">{i + 1}</span>
            <span style={{ borderRadius: '50%', boxShadow: `0 0 0 2.5px ${LUDO_COLORS[state.colors[u]].main}`, display: 'inline-flex' }}>
              <Avatar member={memberById(u)} size={36} badge={false} />
            </span>
            <span className="grow" style={{ minWidth: 0 }}>
              <b className="ellipsis" style={{ display: 'block' }}>
                {name(u)}
              </b>
              <span className="small muted">{state.left.includes(u) ? 'Left the game' : `${(state.tokens[u] ?? []).filter((p) => p >= HOME).length} of ${state.tokensPer} tokens home · ${progress(state, u)} steps`}</span>
            </span>
            {pts[u] ? <b style={{ color: 'var(--teal-dark)' }}>+{pts[u]} pt{pts[u] > 1 ? 's' : ''}</b> : null}
          </div>
        ))}
      </div>
      <WeekLine game={game} kind="ludo" />
      {m && <div className="small muted" style={{ textAlign: 'center' }}>Best moment: {name(m.by)} captured {m.victim === me.uid ? 'you' : name(m.victim)} {50 - m.pos <= 1 ? 'one square' : `${50 - m.pos} squares`} from the home column.</div>}
      {inGame && (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-primary grow" onClick={onRematch} disabled={busy}>
            Rematch
          </button>
          <button className="btn btn-ghost grow" onClick={onShare}>
            Share in a group
          </button>
        </div>
      )}
    </div>
  );
}

/* Fanorona */

export function FanoronaRoom({ game }: { game: Game }) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const nav = useNavigate();
  const ask = useAsk();
  const now = useNow(1000);
  const [selected, setSelected] = useState<number | null>(null);
  const [choose, setChoose] = useState<FMove[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const s = useMemo(() => (game.status === 'waiting' ? null : readFano(game.state)), [game.state, game.status]);
  const setup = (game.state.setup ?? {}) as Record<string, unknown>;
  const sub = `${setup.pace === 'async' ? 'Between calls' : 'Live'} · 2 players`;
  const name = useCallback((u: string) => (u === me.uid ? 'You' : memberById(u)?.preferredName ?? 'Player'), [me.uid, memberById]);

  const side: Side | null = s ? (me.uid === s.a ? 'a' : me.uid === s.b ? 'b' : null) : null;
  const myTurn = !!s && game.status === 'playing' && side === s.turn;
  const moves = useMemo(() => (s && myTurn ? fanoLegal(s) : []), [s, myTurn]);
  const movable = useMemo(() => (s && myTurn ? movablePieces(s) : new Set<number>()), [s, myTurn]);

  useEffect(() => {
    if (s?.chain && myTurn) setSelected(s.chain.piece);
    else if (!myTurn) setSelected(null);
  }, [s?.chain, myTurn]);

  const play = async (m: FMove) => {
    setBusy(true);
    setChoose(null);
    try {
      const ok = await fanoMove(game.id, me.uid, { from: m.from, to: m.to, kind: m.kind });
      if (!ok) toast('That move is not possible now');
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const tap = (i: number) => {
    if (!s || !myTurn || busy) return;
    if (selected != null) {
      const options = moves.filter((m) => m.from === selected && m.to === i);
      if (options.length === 1) return void play(options[0]);
      if (options.length > 1) return setChoose(options);
    }
    if (s.chain) return;
    if (movable.has(i)) setSelected(i);
    else setSelected(null);
  };

  if (game.status === 'waiting' || !s) {
    return (
      <main className="screen no-nav">
        <RoomHeader title="Fanorona" sub={sub} game={game} />
        <div className="pad stack">
          <WaitingRoom game={game}>
            <Link to="/games/fanorona/learn" className="small" style={{ fontWeight: 700 }}>
              New to Fanorona? Learn it in 1 minute
            </Link>
          </WaitingRoom>
          <ChatLine gameId={game.id} canTalk />
        </div>
      </main>
    );
  }

  const top: Side = side === 'b' ? 'a' : 'b';
  const bottom: Side = top === 'a' ? 'b' : 'a';
  const uidOf = (x: Side) => (x === 'a' ? s.a : s.b);
  const captureMoves = moves.filter((m) => m.kind);
  const thinking = Math.max(0, Math.floor((now - s.turnStartedAt) / 1000));
  const canClaim = s.pace === 'live' && game.status === 'playing' && !myTurn && side != null && now - s.turnStartedAt > LIVE_MOVE_MS;
  const preview = selected != null && choose == null ? Array.from(new Set(moves.filter((m) => m.from === selected).flatMap((m) => m.captured))) : choose?.flatMap((m) => m.captured) ?? [];

  const PlayerCard = ({ x }: { x: Side }) => {
    const u = uidOf(x);
    const turn = game.status === 'playing' && s.turn === x;
    return (
      <div className={`fano-player${turn ? ' turn' : ''}`} style={{ ['--pc' as string]: FANO_COLORS[x] }}>
        <span style={{ borderRadius: '50%', boxShadow: `0 0 0 2.5px ${FANO_COLORS[x]}`, display: 'inline-flex' }}>
          <Avatar member={memberById(u)} size={36} />
        </span>
        <span className="grow" style={{ minWidth: 0 }}>
          <b className="ellipsis" style={{ display: 'block' }}>
            {name(u)}
            {turn ? (u === me.uid ? ' · your move' : ' · thinking') : ''}
          </b>
          <span className="small muted">
            {count(s.board, x)} pieces left{turn && s.pace === 'live' ? ` · ${Math.floor(thinking / 60)}:${String(thinking % 60).padStart(2, '0')}` : ''}
          </span>
        </span>
        <span className="dots" aria-hidden="true">
          {Array.from({ length: Math.min(6, Math.ceil(count(s.board, x) / 4)) }, (_, i) => (
            <span key={i} style={{ background: FANO_COLORS[x] }} />
          ))}
        </span>
      </div>
    );
  };

  return (
    <main className="screen no-nav">
      <RoomHeader title={`Fanorona · ${side ? `vs ${name(uidOf(side === 'a' ? 'b' : 'a'))}` : `${name(s.a)} vs ${name(s.b)}`}`} sub={sub} game={game} />
      <div className="pad stack" style={{ gap: 10 }}>
        <PlayerCard x={top} />
        <div className="board-wrap">
          <FanoronaBoard board={s.board} side={side} selected={selected} movable={movable} moves={moves} lastMove={s.lastMove} flip={side === 'b'} onTap={myTurn ? tap : undefined} preview={myTurn ? preview : []} />
        </div>
        <PlayerCard x={bottom} />

        {game.status === 'finished' ? (
          <div className="stack" style={{ gap: 10 }}>
            <div className={`result-hero${game.winners.includes(me.uid) ? ' won' : ''}`}>
              <span className="result-title">
                {game.winners.length === 0 ? 'Draw' : game.winners.includes(me.uid) ? 'You won!' : `${game.winners.map(name).join(' & ')} won`}
              </span>
              <span className="small muted">{game.result === 'time' ? 'On time' : game.result === 'left' ? 'The other player left' : game.result === 'draw' ? 'No capture for 50 moves' : 'All pieces taken'}</span>
            </div>
            <WeekLine game={game} kind="fanorona" />
            {side && (
              <div className="row" style={{ gap: 8 }}>
                <button className="btn btn-primary grow" disabled={busy} onClick={async () => nav(`/games/${await rematch(game, me.uid)}`)}>
                  Rematch
                </button>
                <button className="btn btn-ghost grow" onClick={() => setSharing(true)}>
                  Share in a group
                </button>
              </div>
            )}
          </div>
        ) : myTurn ? (
          <div className="hint-dark">
            {s.chain ? (
              <>
                <span className="row" style={{ gap: 8 }}>
                  <span className="capture-tag">Again!</span>
                  <b>Keep capturing with the same piece</b>
                </span>
                <span className="small" style={{ color: '#B9BDC8' }}>
                  You cannot go back to a point you visited or move in the same direction twice.
                </span>
                <button className="btn btn-block" style={{ background: '#FFFDF9', color: 'var(--ink)', height: 42 }} disabled={busy} onClick={() => void fanoEndChain(game.id, me.uid).catch((e) => toast(errorText(e)))}>
                  End my turn
                </button>
              </>
            ) : captureMoves.length ? (
              <>
                <span className="row" style={{ gap: 8 }}>
                  <span className="capture-tag">Capture!</span>
                  <b>{selected == null ? 'Tap a glowing piece' : `Move to take ${Math.max(...moves.filter((m) => m.from === selected).map((m) => m.captured.length), 0)} piece(s)`}</b>
                </span>
                <span className="small" style={{ color: '#B9BDC8' }}>
                  Capturing is required, so only the pieces that can capture glow.
                </span>
              </>
            ) : (
              <>
                <b>Your move</b>
                <span className="small" style={{ color: '#B9BDC8' }}>
                  No capture this turn. Tap a piece, then a free point next to it.
                </span>
              </>
            )}
          </div>
        ) : (
          <div className="card small muted" style={{ textAlign: 'center' }}>
            {side ? `${name(uidOf(s.turn))} is thinking…` : 'You are watching this game.'}
            {s.pace === 'async' && side ? ' We will notify you when it is your turn.' : ''}
          </div>
        )}

        {canClaim && (
          <button className="btn btn-clay btn-block" onClick={() => void fanoClaimTime(game.id, me.uid).catch((e) => toast(errorText(e)))}>
            {name(uidOf(s.turn))} has not moved for 3 min: claim the win
          </button>
        )}

        <ChatLine gameId={game.id} canTalk />

        {game.status === 'playing' && side && (
          <button className="btn btn-ghost btn-block" onClick={async () => (await ask('Resign this game? The other player wins.', 'Resign')) && leaveGame(game.id, me.uid).catch((e) => toast(errorText(e)))}>
            Resign
          </button>
        )}
      </div>

      <Sheet open={!!choose} onClose={() => setChoose(null)} title="Which capture?">
        <div className="stack">
          <span className="small muted">This move can capture two ways. Pick one.</span>
          {choose?.map((m) => (
            <button key={m.kind} className="btn btn-soft btn-lg btn-block" onClick={() => void play(m)}>
              {m.kind === 'approach' ? 'By approach' : 'By withdrawal'}: take {m.captured.length}
            </button>
          ))}
        </div>
      </Sheet>
      <ShareSheet open={sharing} onClose={() => setSharing(false)} text={`Fanorona: ${game.winners.length ? `${game.winners.map((u) => memberById(u)?.preferredName ?? 'Player').join(' & ')} won` : 'draw'} (${memberById(s.a)?.preferredName ?? 'Player'} vs ${memberById(s.b)?.preferredName ?? 'Player'})`} />
    </main>
  );
}


/* Dominoes */

const TEAM_COLORS = { mine: '#0E7C66', theirs: '#C2410C' };
export const DOM_REACTIONS = ['Good one, partner!', 'Block them!', 'Oops', 'GG'];

export function DominoesRoom({ game }: { game: Game }) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const nav = useNavigate();
  const ask = useAsk();
  const now = useNow(500);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState<number | null>(null);
  const [sharing, setSharing] = useState(false);
  const autoKey = useRef('');
  const roundKey = useRef('');
  const s = useMemo(() => (game.status === 'waiting' ? null : readDominoes(game.state)), [game.state, game.status]);
  const setup = (game.state.setup ?? {}) as Record<string, unknown>;
  const inGame = game.players.includes(me.uid);
  const first = (u: string) => (u === me.uid ? 'You' : (memberById(u)?.preferredName ?? 'Player').split(' ')[0]);
  const sub = `${setup.teams ? '2 vs 2' : `${game.maxPlayers} players`} · ${setup.quick ? 'Quick' : `First to ${TARGET}`} · ${setup.pace === 'async' ? 'Between calls' : 'Live'}`;

  const myTurn = !!s && game.status === 'playing' && !s.between && domCurrent(s) === me.uid && !s.left.includes(me.uid);
  const can = myTurn && s ? domPlayable(s, me.uid) : [];

  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      setBusy(true);
      try {
        await fn();
      } catch (e) {
        toast(errorText(e));
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );

  // Live games: play for a player whose time is up.
  useEffect(() => {
    if (!s || game.status !== 'playing' || s.pace !== 'live' || s.between || !inGame) return;
    const key = `${s.round}:${s.turn}:${s.turnStartedAt}`;
    if (now - s.turnStartedAt > DOM_TURN_MS + 1500 && autoKey.current !== key) {
      autoKey.current = key;
      domAutoplay(game.id, me.uid).catch(() => undefined);
    }
  }, [now, s, game.status, game.id, inGame, me.uid]);

  // Between rounds: deal the next one after a short pause.
  useEffect(() => {
    if (!s || !s.between || !inGame) return;
    const key = `${s.round}`;
    if (now - s.turnStartedAt > 6000 && roundKey.current !== key) {
      roundKey.current = key;
      domNextRound(game.id, me.uid).catch(() => undefined);
    }
  }, [now, s, inGame, game.id, me.uid]);

  if (game.status === 'waiting' || !s) {
    return (
      <main className="screen no-nav">
        <RoomHeader title="Dominoes" sub={sub} game={game} />
        <div className="pad stack">
          <WaitingRoom game={game}>{setup.teams === true && <div className="small muted">Teams: seats 1 and 3 play against seats 2 and 4.</div>}</WaitingRoom>
          <ChatLine gameId={game.id} canTalk />
        </div>
      </main>
    );
  }

  const mySide = inGame ? sideOf(s, me.uid) : null;
  const turnUid = domCurrent(s);
  const left = Math.min(DOM_TURN_MS / 1000, Math.max(0, Math.ceil((DOM_TURN_MS - (now - s.turnStartedAt)) / 1000)));
  const hidden = !s.watchers && !inGame;
  const sideLabel = (side: string) => (s.teams ? s.order.filter((u) => sideOf(s, u) === side).map(first).join(' + ') : first(side));
  const sides = Object.keys(s.scores).sort((a, b) => (a === mySide ? -1 : b === mySide ? 1 : 0));

  const tap = (id: number) => {
    if (!myTurn || busy) return;
    const f = fits(s, id);
    if (f.length === 1) return void act(() => domPlay(game.id, me.uid, id, f[0]));
    if (f.length === 2) setChoosing(id);
  };
  const playOn = (side: 'l' | 'r') => {
    if (choosing == null) return;
    const id = choosing;
    setChoosing(null);
    void act(() => domPlay(game.id, me.uid, id, side));
  };

  const last = s.lastMove;
  let line = '';
  if (myTurn) line = can.length ? (can.length === 1 ? '1 tile fits: tap it to play.' : `${can.length} tiles fit: tap one to play it.`) : s.pile.length ? 'No tile fits: draw from the pile.' : 'No tile fits: you pass.';
  else if (last && last.id === null && last.uid !== me.uid) line = last.drew ? `${first(last.uid)} drew ${last.drew} tile${last.drew === 1 ? '' : 's'}${s.hands[last.uid] ? '' : ''}` : `${first(last.uid)} passed`;
  else line = `${first(turnUid)} is playing`;

  return (
    <main className="screen no-nav">
      <RoomHeader title={`Dominoes${s.teams ? ' · 2 vs 2' : ''}`} sub={sub} game={game} />
      <div className="pad stack" style={{ gap: 10 }}>
        <div className="dom-seats">
          {s.order.map((u) => {
            const mine = mySide != null && sideOf(s, u) === mySide;
            const col = mine ? TEAM_COLORS.mine : TEAM_COLORS.theirs;
            const isTurn = game.status === 'playing' && !s.between && u === turnUid;
            return (
              <div key={u} className={`dom-seat${isTurn ? ' turn' : ''}`} style={{ ['--pc' as string]: col }}>
                <span style={{ borderRadius: '50%', boxShadow: `0 0 0 2.5px ${col}`, display: 'inline-flex' }}>
                  <Avatar member={memberById(u)} size={30} badge={false} />
                </span>
                <span className="grow" style={{ minWidth: 0 }}>
                  <b className="ellipsis" style={{ display: 'block', fontSize: 12 }}>
                    {first(u)}
                    {s.teams && u !== me.uid && mine ? ' · partner' : ''}
                  </b>
                  <span className="row" style={{ gap: 4 }}>
                    {u !== me.uid && <TileBacks n={s.hands[u]?.length ?? 0} />}
                    <span style={{ fontSize: 10, color: isTurn ? col : 'var(--muted)', fontWeight: isTurn ? 700 : 500 }}>
                      {s.left.includes(u) ? 'Left' : isTurn ? (u === me.uid ? 'your turn' : 'playing') : `${s.hands[u]?.length ?? 0} tiles`}
                    </span>
                  </span>
                </span>
              </div>
            );
          })}
        </div>
        <div className="row" style={{ gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
          {sides.map((k) => (
            <span key={k} className="score-chip" style={k === mySide ? { background: 'var(--teal-soft)', color: 'var(--teal-dark)' } : undefined}>
              {sideLabel(k)} {s.scores[k]}
            </span>
          ))}
          {!s.quick && <span className="small muted">first to {TARGET}</span>}
        </div>

        {hidden ? (
          <div className="card small muted" style={{ textAlign: 'center' }}>
            This is a private game: only the players can watch the table.
          </div>
        ) : s.between && s.lastRound ? (
          <RoundPanel s={s} first={first} mySide={mySide} onNext={() => act(() => domNextRound(game.id, me.uid))} canNext={inGame && now - s.turnStartedAt > 4000} />
        ) : (
          <div className="board-wrap">
            <DominoTable line={s.line} pile={s.pile.length} glowEnds={choosing != null ? fits(s, choosing) : undefined} onEnd={choosing != null ? playOn : undefined} />
          </div>
        )}

        {game.status === 'finished' ? (
          <DominoResult game={game} s={s} first={first} onShare={() => setSharing(true)} onRematch={() => act(async () => nav(`/games/${await rematch(game, me.uid)}`))} busy={busy} />
        ) : (
          inGame &&
          !s.between &&
          !s.left.includes(me.uid) && (
            <div className={`hand-panel${myTurn ? ' mine' : ''}`}>
              <DominoHand tiles={s.hands[me.uid] ?? []} playable={can} selected={choosing} onTap={tap} />
              <div className="row" style={{ gap: 10, width: '100%' }}>
                <span className="grow small" style={{ color: 'var(--ink-soft)' }}>
                  <b>{myTurn ? 'Your turn. ' : ''}</b>
                  {line}
                </span>
                {myTurn && can.length === 0 && (
                  <button className="btn btn-clay" style={{ height: 40 }} disabled={busy} onClick={() => act(() => domDraw(game.id, me.uid))}>
                    {s.pile.length ? 'Draw' : 'Pass'}
                  </button>
                )}
                {s.pace === 'live' ? (
                  <span className="turn-clock" style={{ color: left <= 5 ? 'var(--red)' : 'var(--clay)' }}>
                    0:{String(left).padStart(2, '0')}
                  </span>
                ) : null}
              </div>
              <span className="small muted" style={{ alignSelf: 'flex-start' }}>
                {handPips(s.hands[me.uid] ?? [])} dots in my hand
              </span>
            </div>
          )
        )}

        <DomChat gameId={game.id} canTalk={inGame || s.watchers} />

        {game.status === 'playing' && inGame && !s.left.includes(me.uid) && (
          <button className="btn btn-ghost btn-block" onClick={async () => (await ask('Leave this game? The others keep playing if they can.', 'Leave')) && act(() => leaveGame(game.id, me.uid))}>
            Leave game
          </button>
        )}
      </div>
      <Sheet open={choosing != null} onClose={() => setChoosing(null)} title="This tile fits both ends">
        <div className="stack">
          <span className="small muted">Tap a glowing end on the table, or pick here.</span>
          {s.line.length > 0 && (
            <div className="row" style={{ gap: 8 }}>
              <button className="btn btn-lg grow" style={{ background: '#FBBF24', color: '#3D2A00' }} onClick={() => playOn('l')}>
                On the {s.line[0].l} (start)
              </button>
              <button className="btn btn-soft btn-lg grow" onClick={() => playOn('r')}>
                On the {s.line[s.line.length - 1].r} (end)
              </button>
            </div>
          )}
        </div>
      </Sheet>
      <ShareSheet
        open={sharing}
        onClose={() => setSharing(false)}
        text={`Dominoes: ${game.winners.map((u) => memberById(u)?.preferredName ?? 'Player').join(' & ')} won (${Object.entries(s.scores)
          .map(([k, v]) => `${s.teams ? s.order.filter((u) => sideOf(s, u) === k).map((u) => memberById(u)?.preferredName ?? 'Player').join(' + ') : memberById(k)?.preferredName ?? 'Player'} ${v}`)
          .join(' · ')}) 🁫`}
      />
    </main>
  );
}

function DomChat({ gameId, canTalk }: { gameId: string; canTalk: boolean }) {
  return <ChatLine gameId={gameId} canTalk={canTalk} reactions={DOM_REACTIONS} />;
}

function RoundPanel({ s, first, mySide, onNext, canNext }: { s: DomState; first: (u: string) => string; mySide: string | null; onNext: () => void; canNext: boolean }) {
  const r = s.lastRound!;
  const won = mySide != null && r.winners.some((u) => sideOf(s, u) === mySide);
  const losers = s.order.filter((u) => !r.winners.includes(u) && !s.left.includes(u));
  const max = Math.max(TARGET, ...Object.values(s.scores));
  return (
    <div className="round-panel">
      <span className="small" style={{ fontWeight: 700, letterSpacing: 1, color: 'var(--clay)' }}>
        ROUND {s.round}
      </span>
      <b className="title-md" style={{ fontSize: 24 }}>
        {r.out ? `${first(r.out)} went out!` : r.winners.length ? 'Blocked game' : 'Blocked: a tie'}
      </b>
      <span className="small muted" style={{ textAlign: 'center' }}>
        {r.winners.length ? `${won ? 'Your side' : r.winners.map(first).join(' + ')} scores the dots left in the other hands.` : 'Same number of dots on both sides: nobody scores.'}
      </span>
      <div className="card stack" style={{ gap: 8, width: '100%', background: 'var(--sand-2)' }}>
        {losers.map((u) => (
          <div key={u} className="row" style={{ gap: 10 }}>
            <span className="ellipsis" style={{ width: 64, fontSize: 13, fontWeight: 700 }}>
              {first(u)}
            </span>
            <span className="grow" style={{ minWidth: 0, overflow: 'hidden' }}>
              <SmallTiles ids={s.hands[u] ?? []} />
            </span>
            <b>{r.left[u] ?? 0}</b>
          </div>
        ))}
        {r.winners.length > 0 && (
          <div className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: 8, fontWeight: 700 }}>
            <span>{won ? 'Your side' : r.winners.map(first).join(' + ')}</span>
            <span style={{ color: won ? 'var(--teal)' : 'var(--clay)' }}>+{r.points} points</span>
          </div>
        )}
      </div>
      {!s.quick && (
        <div className="stack" style={{ gap: 8, width: '100%' }}>
          {Object.entries(s.scores).map(([k, v]) => (
            <div key={k} className="stack" style={{ gap: 4 }}>
              <span className="row small" style={{ justifyContent: 'space-between', fontWeight: 700 }}>
                <span>{s.teams ? s.order.filter((u) => sideOf(s, u) === k).map(first).join(' + ') : first(k)}</span>
                <span>{v}</span>
              </span>
              <Bar pct={(v / max) * 100} color={k === mySide ? 'var(--teal)' : 'var(--clay)'} height={9} />
            </div>
          ))}
        </div>
      )}
      <button className="btn btn-primary btn-block" disabled={!canNext} onClick={onNext}>
        {canNext ? 'Next round' : 'Next round in a moment…'}
      </button>
    </div>
  );
}

function DominoResult({ game, s, first, onShare, onRematch, busy }: { game: Game; s: DomState; first: (u: string) => string; onShare: () => void; onRematch: () => void; busy: boolean }) {
  const me = useMe();
  const { memberById } = useApp();
  const won = game.winners.includes(me.uid);
  const inGame = game.players.includes(me.uid);
  const fact = (u: string) => {
    const f = s.facts[u];
    if (!f) return '';
    const parts = [];
    if (f.out) parts.push(`went out ${f.out === 1 ? 'once' : `${f.out} times`}`);
    if (f.blocks) parts.push(`blocked ${f.blocks} time${f.blocks === 1 ? '' : 's'}`);
    if (f.best) parts.push(`best round +${f.best}`);
    return parts.join(' · ') || 'Played well';
  };
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className={`result-hero${won ? ' won' : ''}`}>
        {won && (
          <div className="confetti small" aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <span key={i} style={{ left: `${(i * 41) % 100}%`, animationDelay: `${(i % 5) * 0.3}s`, background: ['#D9443A', '#E0A81E', '#1E9E6A', '#2F6FD6'][i % 4] }} />
            ))}
          </div>
        )}
        <span className="row" style={{ gap: 0 }}>
          {game.winners.map((u, i) => (
            <span key={u} style={{ marginLeft: i ? -14 : 0, borderRadius: '50%', boxShadow: '0 0 0 3px #FBBF24', display: 'inline-flex' }}>
              <Avatar member={memberById(u)} size={64} badge={false} />
            </span>
          ))}
        </span>
        <span className="result-title">{won ? (s.teams ? 'Your team won!' : 'You won!') : game.winners.length ? `${game.winners.map(first).join(' & ')} won` : 'Game over'}</span>
        <span className="small muted">
          {Object.entries(s.scores)
            .map(([k, v]) => `${s.teams ? s.order.filter((u) => sideOf(s, u) === k).map(first).join(' + ') : first(k)} ${v}`)
            .join(' · ')}{' '}
          · {s.round} round{s.round === 1 ? '' : 's'}
        </span>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        {s.order.map((u) => (
          <div key={u} className={`rank-row${u === me.uid ? ' me' : ''}`}>
            <Avatar member={memberById(u)} size={34} badge={false} />
            <span className="grow" style={{ minWidth: 0 }}>
              <b className="ellipsis" style={{ display: 'block' }}>
                {first(u)}
              </b>
              <span className="small muted">{s.left.includes(u) ? 'Left the game' : fact(u)}</span>
            </span>
            {game.winners.includes(u) && <b style={{ color: 'var(--teal-dark)' }}>+3 pts</b>}
          </div>
        ))}
      </div>
      <WeekLine game={game} kind="dominoes" />
      {inGame && (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-primary grow" onClick={onRematch} disabled={busy}>
            Rematch
          </button>
          <button className="btn btn-ghost grow" onClick={onShare}>
            Share in a group
          </button>
        </div>
      )}
    </div>
  );
}
