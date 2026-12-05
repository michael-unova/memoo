import { useEffect, useMemo, useRef, useState } from 'react';
import { useAsk } from '../components/Dialog';
import { useParams } from 'react-router-dom';
import { Chess, type Square } from 'chess.js';
import { useApp, useMe } from '../AppContext';
import { Avatar, FaceStack } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Bubbles } from '../components/Loader';
import { BackButton, Empty, Sheet, Spinner } from '../components/ui';
import {
  GAME_INFO,
  LOTO_INTERVAL_MS,
  chessAnswerDraw,
  chessClaimTimeout,
  chessMove,
  chessOfferDraw,
  chessResign,
  inviteToGame,
  joinGame,
  leaveGame,
  lotoClaim,
  lotoDraw,
  morpionMove,
  sendGameChat,
  startLoto,
  watchGame,
  watchGameChat,
} from '../data/games';
import { errorText } from '../data/util';
import { chessClocks, clockText, hasCarton, hasQuine, lotoCard, morpionTurn, POINTS, type Cell } from '../lib/games';
import type { Game, GameChatMessage, Member } from '../data/types';
import { DominoesRoom, FanoronaRoom, LudoRoom } from './BoardGames';

const GLYPH: Record<string, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

function useNow(ms = 250): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

function PlayerBar({ member, label, clock, active, mine }: { member: Member | undefined; label: string; clock?: string; active: boolean; mine: boolean }) {
  return (
    <div className="row" style={{ padding: '6px 4px' }}>
      <span style={{ borderRadius: '50%', boxShadow: active ? '0 0 0 2px #34C3A0' : 'none', display: 'inline-flex' }}>
        <Avatar member={member} size={38} showMood />
      </span>
      <div className="grow">
        <div style={{ fontWeight: 600, fontSize: 14 }}>{mine ? 'You' : member?.preferredName ?? 'Waiting…'}</div>
        <div className="small" style={{ color: active ? '#34C3A0' : '#A9AEBB' }}>
          {label}
        </div>
      </div>
      {clock && (
        <span style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 20, padding: '6px 12px', borderRadius: 10, background: active ? '#34C3A0' : 'var(--ink-2)', color: active ? 'var(--ink)' : '#A9AEBB' }}>{clock}</span>
      )}
    </div>
  );
}

function ChessView({ game }: { game: Game }) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const now = useNow();
  const [selected, setSelected] = useState<Square | null>(null);
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null);
  const ask = useAsk();
  const s = game.state;
  const chess = useMemo(() => new Chess(String(s.fen)), [s.fen]);
  const white = String(s.white ?? '');
  const black = String(s.black ?? '');
  const myColor = me.uid === white ? 'w' : me.uid === black ? 'b' : null;
  const flip = myColor === 'b';
  const turn = chess.turn();
  const playing = game.status === 'playing';
  const clocks = chessClocks(Number(s.whiteMs), Number(s.blackMs), turn, Number(s.lastMoveAt) || null, playing, now);
  const lastMove = s.lastMove as { from: string; to: string } | null;
  const targets = useMemo(() => (selected ? new Set(chess.moves({ square: selected, verbose: true }).map((m) => m.to)) : new Set<string>()), [selected, chess]);
  const myTurn = playing && myColor === turn;
  const flagged = turn === 'w' ? clocks.white <= 0 : clocks.black <= 0;

  const go = async (from: Square, to: Square, promotion = 'q') => {
    setSelected(null);
    try {
      const ok = await chessMove(game.id, me.uid, from, to, promotion);
      if (!ok) toast('That move is not possible now');
    } catch (e) {
      toast(errorText(e));
    }
  };

  const tap = (sq: Square) => {
    if (!myTurn) return;
    const piece = chess.get(sq);
    if (selected && targets.has(sq)) {
      const moving = chess.get(selected);
      if (moving?.type === 'p' && (sq.endsWith('8') || sq.endsWith('1'))) setPromo({ from: selected, to: sq });
      else go(selected, sq);
      return;
    }
    if (piece && piece.color === myColor) setSelected(sq);
    else setSelected(null);
  };

  const files = flip ? ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'] : ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = flip ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const top = flip ? white : black;
  const bottom = flip ? black : white;
  const topColor = flip ? 'w' : 'b';

  return (
    <div className="stack" style={{ gap: 6 }}>
      <PlayerBar member={memberById(top)} mine={top === me.uid} label={topColor === 'w' ? 'White' : 'Black'} active={playing && turn === topColor} clock={clockText(topColor === 'w' ? clocks.white : clocks.black)} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', aspectRatio: '1 / 1', borderRadius: 10, overflow: 'hidden', width: '100%', maxWidth: 440, alignSelf: 'center' }} role="grid" aria-label="Chess board">
        {ranks.map((r) =>
          files.map((f) => {
            const sq = `${f}${r}` as Square;
            const p = chess.get(sq);
            const light = ('abcdefgh'.indexOf(f) + r) % 2 === 0;
            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isSel = selected === sq;
            const isTarget = targets.has(sq);
            const inCheck = p?.type === 'k' && p.color === turn && chess.inCheck();
            const bg = inCheck ? '#E57373' : isSel ? '#F6D35B' : isLast ? (light ? '#E9D98B' : '#C9B458') : light ? '#EFE6D6' : '#7C9A8B';
            return (
              <button
                key={sq}
                onClick={() => tap(sq)}
                aria-label={`${sq}${p ? ` ${p.color === 'w' ? 'white' : 'black'} ${p.type}` : ''}`}
                style={{ position: 'relative', border: 0, padding: 0, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 'min(9.5vw, 40px)', lineHeight: 1, color: p?.color === 'w' ? '#FFFDF9' : '#1B1F2A', textShadow: p?.color === 'w' ? '0 0 1px #1B1F2A, 0 1px 2px rgba(0,0,0,0.6)' : 'none', cursor: myTurn ? 'pointer' : 'default' }}
              >
                {p ? GLYPH[p.type] : ''}
                {isTarget && <span style={{ position: 'absolute', width: p ? '86%' : '28%', height: p ? '86%' : '28%', borderRadius: '50%', border: p ? '3px solid rgba(27,31,42,0.45)' : 0, background: p ? 'transparent' : 'rgba(27,31,42,0.28)' }} />}
              </button>
            );
          }),
        )}
      </div>
      <PlayerBar member={memberById(bottom)} mine={bottom === me.uid} label={(topColor === 'w' ? 'Black' : 'White') + (myTurn ? ' · your move' : '')} active={playing && turn !== topColor} clock={clockText(topColor === 'w' ? clocks.black : clocks.white)} />

      {playing && myColor && (
        <div className="row" style={{ gap: 8 }}>
          {s.drawOffer && s.drawOffer !== me.uid ? (
            <>
              <button className="btn btn-primary grow" onClick={() => chessAnswerDraw(game.id, me.uid, true).catch((e) => toast(errorText(e)))}>
                Accept draw
              </button>
              <button className="btn grow" style={{ background: 'var(--ink-2)', color: '#F4F1EC' }} onClick={() => chessAnswerDraw(game.id, me.uid, false).catch((e) => toast(errorText(e)))}>
                Decline
              </button>
            </>
          ) : (
            <button className="btn grow" style={{ background: 'var(--ink-2)', color: '#F4F1EC' }} disabled={s.drawOffer === me.uid} onClick={() => chessOfferDraw(game.id, me.uid).catch((e) => toast(errorText(e)))}>
              {s.drawOffer === me.uid ? 'Draw offered' : 'Offer draw'}
            </button>
          )}
          {flagged && !myTurn ? (
            <button className="btn btn-clay grow" onClick={() => chessClaimTimeout(game.id, me.uid).catch((e) => toast(errorText(e)))}>
              Claim win on time
            </button>
          ) : (
            <button className="btn grow" style={{ background: 'var(--ink-2)', color: '#F87171' }} onClick={async () => (await ask('Resign this game?', 'Resign', 'Your opponent wins the game.')) && chessResign(game.id, me.uid).catch((e) => toast(errorText(e)))}>
              Resign
            </button>
          )}
        </div>
      )}
      {((s.moves as string[]) ?? []).length > 0 && (
        <div className="small" style={{ color: '#A9AEBB', overflowX: 'auto', whiteSpace: 'nowrap', padding: '2px 4px' }}>
          {((s.moves as string[]) ?? []).map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${m} ` : `${m}  `)).join('')}
        </div>
      )}

      <Sheet open={!!promo} onClose={() => setPromo(null)} title="Promote to">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
          {['q', 'r', 'b', 'n'].map((p) => (
            <button
              key={p}
              className="btn btn-soft"
              style={{ height: 72, fontSize: 40 }}
              aria-label={{ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[p]}
              onClick={() => {
                if (promo) go(promo.from, promo.to, p);
                setPromo(null);
              }}
            >
              {GLYPH[p]}
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function MorpionView({ game }: { game: Game }) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const board = ((game.state.board as Cell[]) ?? Array(9).fill('')) as Cell[];
  const x = String(game.state.x ?? '');
  const o = String(game.state.o ?? '');
  const turn = morpionTurn(board);
  const myMark = me.uid === x ? 'X' : me.uid === o ? 'O' : null;
  const myTurn = game.status === 'playing' && myMark === turn;
  const line = (game.state.line as number[] | null) ?? [];

  return (
    <div className="stack">
      <div className="row">
        <PlayerBar member={memberById(x)} mine={x === me.uid} label="X" active={game.status === 'playing' && turn === 'X'} />
        <PlayerBar member={memberById(o)} mine={o === me.uid} label="O" active={game.status === 'playing' && turn === 'O'} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, width: '100%', maxWidth: 340, alignSelf: 'center' }}>
        {board.map((c, i) => (
          <button
            key={i}
            onClick={() => myTurn && !c && morpionMove(game.id, me.uid, i).catch((e) => toast(errorText(e)))}
            aria-label={`Cell ${i + 1}${c ? ` ${c}` : ''}`}
            style={{ aspectRatio: '1 / 1', border: 0, borderRadius: 18, background: line.includes(i) ? '#34C3A0' : 'var(--ink-2)', color: c === 'X' ? '#F472B6' : '#34C3A0', fontFamily: 'var(--display)', fontSize: 54, fontWeight: 700, ...(line.includes(i) ? { color: 'var(--ink)' } : {}) }}
          >
            {c}
          </button>
        ))}
      </div>
      {game.status === 'playing' && (
        <div className="small" style={{ textAlign: 'center', color: myTurn ? '#34C3A0' : '#A9AEBB' }}>
          {myTurn ? 'Your turn' : myMark ? 'Waiting for the other player' : 'You are watching'}
        </div>
      )}
    </div>
  );
}

function LotoView({ game }: { game: Game }) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const now = useNow(1000);
  const drawn = (game.state.drawn as number[]) ?? [];
  const playing = game.players.includes(me.uid);
  const card = useMemo(() => (playing ? lotoCard(game.id, me.uid) : null), [game.id, me.uid, playing]);
  const last = drawn[drawn.length - 1];
  const drawnSet = new Set(drawn);
  const lastDrawAt = Number(game.state.lastDrawAt) || 0;
  const busy = useRef(false);

  // The host's phone calls the numbers; another player takes over if the host is away.
  useEffect(() => {
    if (game.status !== 'playing' || !playing || busy.current) return;
    const due = now - lastDrawAt >= LOTO_INTERVAL_MS;
    const stale = now - lastDrawAt > LOTO_INTERVAL_MS * 2.5;
    if ((game.hostId === me.uid && due) || stale) {
      busy.current = true;
      lotoDraw(game.id, me.uid)
        .catch(() => undefined)
        .finally(() => (busy.current = false));
    }
  }, [now, lastDrawAt, game.status, game.hostId, game.id, me.uid, playing]);

  const claim = async (kind: 'quine' | 'carton') => {
    try {
      const r = await lotoClaim(game.id, me.uid, kind);
      toast(r === 'won' ? (kind === 'quine' ? `Quine! +${POINTS.lotoQuine} points` : `Carton plein! +${POINTS.lotoCarton} points`) : r === 'late' ? 'Someone was faster' : 'Not yet, check your card');
    } catch (e) {
      toast(errorText(e));
    }
  };

  const canQuine = !!card && !game.state.quine && hasQuine(card, drawn);
  const canCarton = !!card && !game.state.carton && hasCarton(card, drawn);
  const nextIn = Math.max(0, Math.ceil((LOTO_INTERVAL_MS - (now - lastDrawAt)) / 1000));

  return (
    <div className="stack">
      <div className="card row" style={{ background: 'var(--clay)', color: '#fff' }}>
        <div className="grow">
          <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 20 }}>{drawn.length ? `Number ${drawn.length} of 90` : 'Get ready'}</div>
          <div className="small" style={{ color: '#FFE4D4' }}>
            {game.status === 'playing' ? `Next number in ${nextIn} s` : game.status === 'waiting' ? 'Waiting for the host to start' : 'Game over'}
          </div>
        </div>
        <div style={{ width: 64, height: 64, borderRadius: 32, background: '#FFFDF9', color: 'var(--clay)', fontFamily: 'var(--display)', fontWeight: 700, fontSize: 30, display: 'flex', alignItems: 'center', justifyContent: 'center' }} aria-live="polite">
          {last ?? '–'}
        </div>
      </div>
      {drawn.length > 1 && (
        <div className="row small" style={{ gap: 6, overflowX: 'auto', color: '#D8DBE2' }}>
          {drawn
            .slice(-12, -1)
            .reverse()
            .map((n) => (
              <span key={n} style={{ minWidth: 30, height: 30, borderRadius: 15, background: 'var(--ink-2)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                {n}
              </span>
            ))}
        </div>
      )}

      {card ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(9, 1fr)', gap: 3, background: '#FFFDF9', padding: 6, borderRadius: 14 }} aria-label="My card">
          {card.flat().map((n, i) => {
            const hit = n != null && drawnSet.has(n);
            return (
              <div key={i} style={{ aspectRatio: '1 / 1.15', borderRadius: 6, background: n == null ? '#EEE9E1' : hit ? 'var(--clay)' : '#FFF7EE', color: hit ? '#fff' : 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 'min(4.2vw, 18px)' }}>
                {n ?? ''}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="small" style={{ color: '#A9AEBB' }}>
          You are watching. Join before the game starts to get a card.
        </div>
      )}

      {playing && game.status === 'playing' && (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn grow" style={{ background: canQuine ? '#F59E0B' : 'var(--ink-2)', color: canQuine ? 'var(--ink)' : '#A9AEBB' }} disabled={!canQuine} onClick={() => claim('quine')}>
            Quine!
          </button>
          <button className="btn grow" style={{ background: canCarton ? '#34C3A0' : 'var(--ink-2)', color: canCarton ? 'var(--ink)' : '#A9AEBB' }} disabled={!canCarton} onClick={() => claim('carton')}>
            Carton plein!
          </button>
        </div>
      )}
      <div className="small" style={{ color: '#A9AEBB' }}>
        {game.state.quine ? `Quine: ${memberById(String(game.state.quine))?.preferredName ?? 'someone'}. ` : 'First full row wins the Quine. '}
        {game.state.carton ? `Carton plein: ${memberById(String(game.state.carton))?.preferredName ?? 'someone'}.` : 'All 15 numbers wins the game.'}
      </div>
    </div>
  );
}

function RoomChat({ gameId }: { gameId: string }) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const [msgs, setMsgs] = useState<GameChatMessage[]>([]);
  const [text, setText] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => watchGameChat(gameId, setMsgs), [gameId]);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [msgs.length]);

  const send = () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    sendGameChat(gameId, me.uid, t).catch((e) => {
      toast(errorText(e));
      setText(t);
    });
  };

  return (
    <section className="card stack" style={{ background: 'var(--ink-2)', color: '#F4F1EC', gap: 8 }} aria-label="Room chat">
      <span className="small" style={{ fontWeight: 700, letterSpacing: 0.8, color: '#A9AEBB' }}>
        ROOM CHAT · PLAYERS AND WATCHERS
      </span>
      <div ref={box} className="stack" style={{ gap: 6, maxHeight: 220, overflowY: 'auto' }}>
        {msgs.length === 0 && <span className="small" style={{ color: '#A9AEBB' }}>Say something to the room.</span>}
        {msgs.map((m) => (
          <span key={m.id} style={{ fontSize: 14, lineHeight: 1.4, overflowWrap: 'anywhere' }}>
            <b style={{ color: m.senderId === me.uid ? '#34C3A0' : '#FDBA8C' }}>{m.senderId === me.uid ? 'You' : memberById(m.senderId)?.preferredName ?? 'Someone'}</b> {m.text}
          </span>
        ))}
      </div>
      <div className="row">
        <input
          className="input grow"
          style={{ background: 'var(--ink)', color: '#F4F1EC', borderColor: '#3A4152', height: 44 }}
          placeholder="Message the room"
          aria-label="Message the room"
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
        />
        <button className="icon-btn" style={{ background: '#34C3A0', color: 'var(--ink)' }} aria-label="Send to room" onClick={send}>
          <Icon name="send" size={18} />
        </button>
      </div>
    </section>
  );
}

export function GameRoom() {
  const { id = '' } = useParams();
  const me = useMe();
  const { memberById, members, toast } = useApp();
  const [game, setGame] = useState<Game | null | undefined>(undefined);
  const [inviting, setInviting] = useState(false);
  const ask = useAsk();
  const [busy, setBusy] = useState(false);

  useEffect(() => watchGame(id, setGame, () => setGame(null)), [id]);

  if (game === undefined) return <Spinner text="Opening the game" />;
  if (game === null) {
    return (
      <main className="screen no-nav">
        <header className="topbar">
          <BackButton to="/games" />
          <h1>Game</h1>
        </header>
        <Empty title="This game no longer exists" />
      </main>
    );
  }

  if (game.type === 'ludo') return <LudoRoom game={game} />;
  if (game.type === 'fanorona') return <FanoronaRoom game={game} />;
  if (game.type === 'dominoes') return <DominoesRoom game={game} />;

  const info = GAME_INFO[game.type];
  const inGame = game.players.includes(me.uid);
  const canJoin = game.status === 'waiting' && !inGame && game.players.length < game.maxPlayers;
  const name = (u: string) => (u === me.uid ? 'You' : memberById(u)?.preferredName ?? 'Someone');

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

  const resultText = () => {
    if (game.result === 'Cancelled by the host') return 'Cancelled by the host';
    if (game.winners.length === 0) return game.result === 'stalemate' ? 'Stalemate: draw' : game.result === 'draw' ? 'Draw' : game.result || 'Game over';
    const why = { checkmate: 'by checkmate', resigned: 'by resignation', time: 'on time', left: 'the other player left', line: '', carton: '' }[game.result] ?? '';
    return `${game.winners.map(name).join(' & ')} won${why ? ` ${why}` : ''}`;
  };

  return (
    <main className="screen no-nav" style={{ background: 'var(--ink)', color: '#F4F1EC', minHeight: '100dvh' }}>
      <header className="topbar" style={{ background: 'rgba(27,31,42,0.94)', color: '#F4F1EC' }}>
        <span style={{ color: '#F4F1EC', display: 'inline-flex' }}>
          <BackButton to="/games" />
        </span>
        <h1 style={{ color: '#F4F1EC' }}>{info.label}</h1>
        <span className="small row" style={{ gap: 6, color: '#A9AEBB' }}>
          {game.status === 'playing' && <span style={{ width: 8, height: 8, borderRadius: 4, background: '#F87171' }} />}
          {game.status === 'playing' ? 'Live' : game.status === 'waiting' ? 'Waiting' : 'Finished'}
        </span>
      </header>
      <div className="pad stack">
        {game.status === 'waiting' && (
          <div className="card stack" style={{ background: 'var(--ink-2)', color: '#F4F1EC' }}>
            <div className="row">
              <Bubbles size={42} a="#34C3A0" b="#F0743E" tail />
              <div className="grow">
                <div style={{ fontWeight: 700 }}>
                  {game.players.length}/{game.maxPlayers} players
                </div>
                <div className="small" style={{ color: '#A9AEBB' }}>
                  {game.type === 'loto' ? 'The host starts when everyone is in' : 'Starts as soon as a second player joins'}
                </div>
              </div>
              <FaceStack members={game.players.map(memberById)} size={28} />
            </div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {canJoin && (
                <button className="btn btn-primary grow" disabled={busy} onClick={() => act(() => joinGame(game.id, me.uid))}>
                  Join game
                </button>
              )}
              {inGame && (
                <button className="btn grow" style={{ background: '#34C3A0', color: 'var(--ink)' }} onClick={() => setInviting(true)}>
                  Invite people
                </button>
              )}
              {game.type === 'loto' && game.hostId === me.uid && (
                <button className="btn btn-clay grow" disabled={busy || game.players.length < 2} onClick={() => act(() => startLoto(game.id, me.uid))}>
                  Start calling numbers
                </button>
              )}
              {inGame && (
                <button className="btn grow" style={{ background: 'transparent', color: '#F87171', border: '1px solid #3A4152' }} disabled={busy} onClick={() => act(() => leaveGame(game.id, me.uid))}>
                  {game.hostId === me.uid ? 'Cancel game' : 'Leave'}
                </button>
              )}
            </div>
          </div>
        )}

        {game.status === 'finished' && (
          <div className="card row" style={{ background: game.winners.includes(me.uid) ? '#34C3A0' : 'var(--ink-2)', color: game.winners.includes(me.uid) ? 'var(--ink)' : '#F4F1EC' }}>
            <Icon name="trophy" />
            <strong className="grow">{resultText()}</strong>
          </div>
        )}

        {game.type === 'chess' && (game.status !== 'waiting' || game.players.length === 2) && <ChessView game={game} />}
        {game.type === 'morpion' && (game.status !== 'waiting' || game.players.length === 2) && <MorpionView game={game} />}
        {game.type === 'loto' && <LotoView game={game} />}

        {game.status === 'playing' && !inGame && (
          <div className="small" style={{ color: '#A9AEBB', textAlign: 'center' }}>
            You are watching this game.
          </div>
        )}
        {game.status === 'playing' && inGame && game.type === 'loto' && (
          <button className="btn" style={{ background: 'transparent', color: '#F87171', border: '1px solid #3A4152' }} onClick={async () => (await ask('Leave this loto game?', 'Leave')) && act(() => leaveGame(game.id, me.uid))}>
            Leave game
          </button>
        )}

        <RoomChat gameId={game.id} />
      </div>

      <Sheet open={inviting} onClose={() => setInviting(false)} title="Invite people">
        <div className="list" style={{ background: 'var(--sand-2)', color: 'var(--ink)' }}>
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
    </main>
  );
}
