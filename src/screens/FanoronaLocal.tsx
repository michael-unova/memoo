import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { FANO_COLORS, FanoronaBoard } from '../components/FanoronaBoard';
import { BackButton, Segmented, Sheet } from '../components/ui';
import { createGame } from '../data/games';
import { errorText } from '../data/util';
import { applyMove, botMove, count, endChain, legalMoves, movablePieces, newFanorona, outcome, type FMove, type FanoronaState } from '../lib/fanorona';

/** One row of points with pieces, for the rules pictures. */
function MiniRow({ pieces, from, to, captured, label }: { pieces: Record<number, 'a' | 'b'>; from?: number; to?: number; captured?: number[]; label: string }) {
  const sx = 26;
  const X = (k: number) => 12 + k * sx;
  return (
    <svg width={156} height={38} viewBox="0 -6 156 38" role="img" aria-label={label} style={{ flexShrink: 0 }}>
      <line x1={12} y1={17} x2={X(5)} y2={17} stroke="#7A5A2E" strokeWidth={1.5} />
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <circle key={k} cx={X(k)} cy={17} r={2.5} fill="#7A5A2E" />
      ))}
      {Object.entries(pieces).map(([k, side]) => {
        const x = X(Number(k));
        const cap = captured?.includes(Number(k));
        return (
          <g key={k}>
            <circle cx={x} cy={17} r={9} fill={FANO_COLORS[side]} stroke="#fff" strokeWidth={1.6} />
            {cap && <path d={`M${x - 4} 13l8 8M${x + 4} 13l-8 8`} stroke="#fff" strokeWidth={2} strokeLinecap="round" />}
          </g>
        );
      })}
      {from != null && to != null && (
        <>
          <path d={`M${X(from) + (to > from ? 9 : -9)} 4 Q${(X(from) + X(to)) / 2} -5 ${X(to) + (to > from ? -2 : 2)} 4`} fill="none" stroke="#1B1F2A" strokeWidth={1.6} markerEnd="url(#mini-arrow)" />
          <circle cx={X(to)} cy={17} r={9} fill="none" stroke={FANO_COLORS.a} strokeWidth={1.6} strokeDasharray="3 2" />
        </>
      )}
      <defs>
        <marker id="mini-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0L10 5 0 10z" fill="#1B1F2A" />
        </marker>
      </defs>
    </svg>
  );
}

function Step({ n, title, text, pic }: { n: number; title: string; text: string; pic: ReactNode }) {
  return (
    <div className="card row" style={{ gap: 12, padding: 12, alignItems: 'center' }}>
      <span className="step-n">{n}</span>
      <span className="grow" style={{ minWidth: 0 }}>
        <b style={{ display: 'block', fontSize: 14 }}>{title}</b>
        <span className="small muted" style={{ lineHeight: 1.35 }}>
          {text}
        </span>
      </span>
      <span className="mini-pic">{pic}</span>
    </div>
  );
}

export function NewFanoronaSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useMe();
  const { members, toast } = useApp();
  const nav = useNavigate();
  const [pace, setPace] = useState<'live' | 'async'>('live');
  const [who, setWho] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const shown = members.filter((m) => m.uid !== me.uid && m.preferredName.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 40);
  const start = async () => {
    setBusy(true);
    try {
      const id = await createGame(me.uid, 'fanorona', who ? [who] : [], { pace });
      onClose();
      nav(`/games/${id}`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title="Challenge a colleague">
      <div className="stack">
        <Segmented
          label="How we play"
          value={pace}
          onChange={setPace}
          options={[
            { value: 'live', label: <span className="seg-2">Live now<small>3 min per move</small></span> },
            { value: 'async', label: <span className="seg-2">Between calls<small>move when you can</small></span> },
          ]}
        />
        <input className="input" placeholder="Search a colleague" aria-label="Search a colleague" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="list" style={{ background: 'var(--sand-2)', maxHeight: '36dvh', overflowY: 'auto' }}>
          {shown.map((m) => (
            <button key={m.uid} className="list-item" aria-pressed={who === m.uid} onClick={() => setWho(who === m.uid ? null : m.uid)} style={{ minHeight: 56 }}>
              <Avatar member={m} size={38} />
              <span className="grow title">{m.preferredName}</span>
              <span className={`check${who === m.uid ? ' on' : ''}`} />
            </button>
          ))}
        </div>
        <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={start}>
          {who ? 'Send the challenge' : 'Open a game anyone can join'}
        </button>
      </div>
    </Sheet>
  );
}

export function FanoronaLearn() {
  const nav = useNavigate();
  const [challenge, setChallenge] = useState(false);
  const start = useMemo(() => newFanorona(), []);
  return (
    <main className="screen no-nav">
      <header className="topbar">
        <BackButton to="/games" />
        <div className="grow">
          <h1>Fanorona</h1>
          <div className="small muted">Madagascar's board game</div>
        </div>
      </header>
      <div className="pad stack" style={{ gap: 10 }}>
        <div className="board-wrap">
          <FanoronaBoard board={start.board} side={null} selected={null} movable={new Set()} moves={[]} lastMove={null} />
        </div>
        <h2 className="title-md">Learn in 1 minute</h2>
        <Step n={1} title="Move one step" text="Slide a piece along a line to the next empty point." pic={<MiniRow pieces={{ 1: 'a' }} from={1} to={2} label="A piece moves one step" />} />
        <Step n={2} title="Capture by approach" text="Move toward the enemy line. Every piece in that line is taken." pic={<MiniRow pieces={{ 1: 'a', 3: 'b', 4: 'b' }} from={1} to={2} captured={[3, 4]} label="Capture by approach" />} />
        <Step n={3} title="Capture by withdrawal" text="Move away from an enemy next to you. Its line is taken." pic={<MiniRow pieces={{ 2: 'b', 3: 'a' }} from={3} to={4} captured={[2]} label="Capture by withdrawal" />} />
        <Step n={4} title="Keep going" text="After a capture the same piece can capture again. Take every enemy piece to win." pic={<MiniRow pieces={{ 0: 'a', 2: 'b', 4: 'b' }} label="Chain captures" />} />
        <div className="small muted" style={{ padding: '0 4px' }}>
          Capturing is required when you can. Memoo shows which pieces can capture, so you never miss one.
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-primary grow wrap" onClick={() => setChallenge(true)}>
            Challenge a colleague
          </button>
          <button className="btn btn-ghost grow wrap" onClick={() => nav('/games/fanorona/practice')}>
            Practice vs bot
          </button>
        </div>
      </div>
      <NewFanoronaSheet open={challenge} onClose={() => setChallenge(false)} />
    </main>
  );
}

/** Play against the phone, nothing is saved. */
export function FanoronaPractice() {
  const me = useMe();
  const [level, setLevel] = useState<'easy' | 'normal'>('easy');
  const [s, setS] = useState<FanoronaState>(() => newFanorona());
  const [selected, setSelected] = useState<number | null>(null);
  const [choose, setChoose] = useState<FMove[] | null>(null);
  const out = outcome(s);
  const myTurn = s.turn === 'a' && !out;
  const moves = useMemo(() => (myTurn ? legalMoves(s) : []), [s, myTurn]);
  const movable = useMemo(() => (myTurn ? movablePieces(s) : new Set<number>()), [s, myTurn]);

  useEffect(() => {
    if (s.chain && s.turn === 'a') setSelected(s.chain.piece);
  }, [s.chain, s.turn]);

  // The bot plays its whole turn, one capture at a time so you can follow it.
  useEffect(() => {
    if (out || s.turn !== 'b') return;
    const t = window.setTimeout(() => {
      const m = botMove(s, level);
      if (!m) return setS({ ...s, chain: null, turn: 'a' });
      setS(applyMove(s, m));
    }, s.chain ? 650 : 800);
    return () => window.clearTimeout(t);
  }, [s, level, out]);

  const play = (m: FMove) => {
    setChoose(null);
    setSelected(null);
    setS(applyMove(s, m));
  };

  const tap = (i: number) => {
    if (!myTurn) return;
    if (selected != null) {
      const options = moves.filter((m) => m.from === selected && m.to === i);
      if (options.length === 1) return play(options[0]);
      if (options.length > 1) return setChoose(options);
    }
    if (s.chain) return;
    setSelected(movable.has(i) ? i : null);
  };

  const preview = selected != null ? Array.from(new Set(moves.filter((m) => m.from === selected).flatMap((m) => m.captured))) : [];

  return (
    <main className="screen no-nav">
      <header className="topbar">
        <BackButton to="/games/fanorona/learn" />
        <div className="grow">
          <h1>Practice</h1>
          <div className="small muted">You play green and start. Nothing is saved.</div>
        </div>
      </header>
      <div className="pad stack" style={{ gap: 10 }}>
        <Segmented label="Bot level" value={level} onChange={setLevel} options={[{ value: 'easy', label: 'Easy bot' }, { value: 'normal', label: 'Normal bot' }]} />
        <div className="fano-player">
          <span className="bot-face">B</span>
          <span className="grow">
            <b>Memoo bot</b>
            <span className="small muted" style={{ display: 'block' }}>
              {count(s.board, 'b')} pieces left{s.turn === 'b' && !out ? ' · thinking…' : ''}
            </span>
          </span>
        </div>
        <div className="board-wrap">
          <FanoronaBoard board={s.board} side="a" selected={selected} movable={movable} moves={moves} lastMove={s.lastMove} onTap={tap} preview={preview} />
        </div>
        <div className="fano-player turn" style={{ ['--pc' as string]: FANO_COLORS.a }}>
          <Avatar member={me} size={36} />
          <span className="grow">
            <b>You{myTurn ? ' · your move' : ''}</b>
            <span className="small muted" style={{ display: 'block' }}>
              {count(s.board, 'a')} pieces left
            </span>
          </span>
        </div>
        {out ? (
          <div className={`result-hero${out === 'a' ? ' won' : ''}`}>
            <span className="result-title">{out === 'draw' ? 'Draw' : out === 'a' ? 'You won!' : 'The bot won'}</span>
            <button className="btn btn-primary" onClick={() => (setS(newFanorona()), setSelected(null))}>
              Play again
            </button>
          </div>
        ) : s.chain && myTurn ? (
          <button className="btn btn-dark btn-block" onClick={() => (setS(endChain(s)), setSelected(null))}>
            End my turn
          </button>
        ) : (
          <div className="small muted" style={{ textAlign: 'center' }}>
            {myTurn ? (moves.some((m) => m.kind) ? 'Capture is required: tap a glowing piece.' : 'Tap a piece, then a free point next to it.') : 'The bot is playing…'}
          </div>
        )}
      </div>
      <Sheet open={!!choose} onClose={() => setChoose(null)} title="Which capture?">
        <div className="stack">
          {choose?.map((m) => (
            <button key={m.kind} className="btn btn-soft btn-lg btn-block" onClick={() => play(m)}>
              {m.kind === 'approach' ? 'By approach' : 'By withdrawal'}: take {m.captured.length}
            </button>
          ))}
        </div>
      </Sheet>
    </main>
  );
}
