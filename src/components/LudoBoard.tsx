import { memo, type ReactElement } from 'react';
import { HOME, HOME_COLUMN, LUDO_COLORS, START, TRACK, YARD, YARD_ORIGIN, hintFor, targetOf, tokenSpot, type LudoColor, type LudoState } from '../lib/ludo';
import { initials } from '../lib/ids';

const C = 10; // one grid cell in SVG units; the board is 150 x 150
const COLOR_LIST: LudoColor[] = ['red', 'green', 'yellow', 'blue'];

const HINT_TEXT = { capture: 'Capture!', home: 'Home!', safe: 'Safe', out: 'Out', move: '' } as const;

const Static = memo(function Static() {
  const cells: ReactElement[] = [];
  const colored = new Map<string, string>();
  for (const color of COLOR_LIST) {
    HOME_COLUMN[color].forEach(([r, c]) => colored.set(`${r},${c}`, LUDO_COLORS[color].main));
    const [r, c] = TRACK[START[color]];
    colored.set(`${r},${c}`, LUDO_COLORS[color].main);
  }
  TRACK.forEach(([r, c]) => {
    cells.push(<rect key={`t${r},${c}`} x={c * C} y={r * C} width={C} height={C} fill={colored.get(`${r},${c}`) ?? '#FFFDF9'} stroke="#D8D1C6" strokeWidth="0.35" />);
  });
  for (const color of COLOR_LIST) {
    HOME_COLUMN[color].forEach(([r, c]) => cells.push(<rect key={`h${r},${c}`} x={c * C} y={r * C} width={C} height={C} fill={LUDO_COLORS[color].main} stroke="#D8D1C6" strokeWidth="0.35" />));
  }
  const stars = [8, 21, 34, 47].map((i) => TRACK[i]);
  return (
    <g>
      <rect width="150" height="150" rx="6" fill="#FFFDF9" />
      {cells}
      {stars.map(([r, c]) => (
        <path key={`s${r},${c}`} transform={`translate(${c * C + 5} ${r * C + 5}) scale(0.42)`} d="M0 -9l2.6 5.6 6.1.7-4.5 4.2 1.2 6L0 4.5-5.4 7.5l1.2-6-4.5-4.2 6.1-.7z" fill="#C9C2B6" />
      ))}
      {COLOR_LIST.map((color) => {
        const [r0, c0] = YARD_ORIGIN[color];
        const main = LUDO_COLORS[color].main;
        return (
          <g key={color}>
            <rect x={c0 * C + 0.6} y={r0 * C + 0.6} width={6 * C - 1.2} height={6 * C - 1.2} rx="5" fill={main} />
            <rect x={(c0 + 1) * C} y={(r0 + 1) * C} width={4 * C} height={4 * C} rx="4" fill="#FFFDF9" />
            {[0, 1, 2, 3].map((t) => {
              const p = tokenSpot(color, YARD, t);
              return <circle key={t} cx={p.x * C} cy={p.y * C} r={4.2} fill="none" stroke={main} strokeWidth="0.7" strokeDasharray="1.6 1.6" opacity="0.55" />;
            })}
          </g>
        );
      })}
      <path d="M60 60L60 90L75 75z" fill={LUDO_COLORS.red.main} />
      <path d="M60 60L90 60L75 75z" fill={LUDO_COLORS.green.main} />
      <path d="M90 60L90 90L75 75z" fill={LUDO_COLORS.yellow.main} />
      <path d="M60 90L90 90L75 75z" fill={LUDO_COLORS.blue.main} />
    </g>
  );
});

interface Props {
  state: LudoState;
  me: string;
  names: (uid: string) => string;
  /** Tokens I can move right now (my turn, dice rolled). */
  movable: number[];
  busy: boolean;
  onToken: (token: number) => void;
}

export function LudoBoard({ state, me, names, movable, busy, onToken }: Props) {
  const dice = state.dice;
  // Group tokens by cell to spread stacks a little.
  const stacks = new Map<string, number>();
  const placed: { uid: string; token: number; x: number; y: number; color: LudoColor; offset: number }[] = [];
  for (const uid of state.order) {
    if (state.left.includes(uid)) continue;
    const color = state.colors[uid];
    (state.tokens[uid] ?? []).forEach((pos, token) => {
      const p = tokenSpot(color, pos, token);
      const key = pos === YARD || pos >= HOME ? `${uid}:${token}` : `${p.x},${p.y}`;
      const n = stacks.get(key) ?? 0;
      stacks.set(key, n + 1);
      placed.push({ uid, token, x: p.x, y: p.y, color, offset: n });
    });
  }
  const ghosts =
    dice != null
      ? movable.map((t) => {
          const from = state.tokens[me][t];
          const to = targetOf(from, dice) ?? from;
          const spot = tokenSpot(state.colors[me], to, t);
          return { t, spot, hint: hintFor(state, me, t, dice) };
        })
      : [];
  const last = state.lastMove;

  return (
    <svg className="ludo-board" viewBox="0 0 150 150" role="img" aria-label="Ludo board">
      <Static />
      {last && last.to >= 0 && last.to <= 55 && state.colors[last.uid] && (
        (() => {
          const p = tokenSpot(state.colors[last.uid], last.to, last.token);
          return <rect x={(p.x - 0.5) * C} y={(p.y - 0.5) * C} width={C} height={C} fill="none" stroke="#1B1F2A" strokeOpacity="0.25" strokeWidth="0.8" rx="1.5" />;
        })()
      )}
      {ghosts.map(({ t, spot, hint }) => {
        const text = HINT_TEXT[hint];
        return (
          <g key={`g${t}`} pointerEvents="none">
            <circle cx={spot.x * C} cy={spot.y * C} r={4.3} fill="none" stroke="#1B1F2A" strokeWidth="0.8" strokeDasharray="1.4 1.1" />
            {text && (
              <g transform={`translate(${Math.min(140, Math.max(10, spot.x * C))} ${Math.max(6, spot.y * C - 9)})`}>
                <rect x="-11" y="-4.2" width="22" height="7.6" rx="3.8" fill={hint === 'capture' ? '#D9443A' : '#1B1F2A'} />
                <text x="0" y="1.4" textAnchor="middle" fontSize="4.2" fontWeight="700" fill="#fff" fontFamily="Inter, sans-serif">
                  {text}
                </text>
              </g>
            )}
          </g>
        );
      })}
      {placed.map(({ uid, token, x, y, color, offset }) => {
        const mine = uid === me && movable.includes(token);
        const dx = offset ? ((offset % 2) * 2 - 1) * 1.6 : 0;
        const dy = offset ? (offset > 1 ? 1.6 : -1.2) : 0;
        const label = initials(names(uid));
        const pos = state.tokens[uid][token];
        const finished = pos >= HOME;
        return (
          <g
            key={`${uid}:${token}`}
            className={`ludo-token${mine ? ' can-move' : ''}`}
            style={{ transform: `translate(${x * C + dx}px, ${y * C + dy}px)` }}
            onClick={mine && !busy ? () => onToken(token) : undefined}
            role={mine ? 'button' : undefined}
            aria-label={mine ? `Move token ${token + 1}` : undefined}
            tabIndex={mine ? 0 : undefined}
            onKeyDown={mine ? (e) => (e.key === 'Enter' || e.key === ' ') && onToken(token) : undefined}
          >
            {mine && <circle r="6.2" className="ludo-glow" fill={LUDO_COLORS[color].main} />}
            {mine && <circle r="6.2" fill="none" stroke="#1B1F2A" strokeWidth="0.8" />}
            <circle r={finished ? 2.6 : 3.8} cy="0.5" fill="rgba(0,0,0,0.25)" />
            <circle r={finished ? 2.6 : 3.8} fill={LUDO_COLORS[color].main} stroke="#fff" strokeWidth="1" />
            {!finished && (
              <text y="1.25" textAnchor="middle" fontSize="3.3" fontWeight="700" fill="#fff" fontFamily="Inter, sans-serif" pointerEvents="none">
                {label}
              </text>
            )}
            {mine && <circle r="7.5" fill="transparent" />}
          </g>
        );
      })}
    </svg>
  );
}

export function Dice({ value, rolling, size = 56 }: { value: number | null; rolling?: boolean; size?: number }) {
  const P: Record<number, [number, number][]> = {
    1: [[2, 2]],
    2: [[1, 1], [3, 3]],
    3: [[1, 1], [2, 2], [3, 3]],
    4: [[1, 1], [3, 1], [1, 3], [3, 3]],
    5: [[1, 1], [3, 1], [2, 2], [1, 3], [3, 3]],
    6: [[1, 1], [3, 1], [1, 2], [3, 2], [1, 3], [3, 3]],
  };
  const v = value ?? 6;
  return (
    <svg className={`dice${rolling ? ' rolling' : ''}`} width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={value ? `Dice shows ${value}` : 'Dice'}>
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#fff" stroke="#1B1F2A" strokeWidth="1.5" />
      {(value ? P[v] : []).map(([x, y], i) => (
        <circle key={i} cx={x * 6} cy={y * 6} r="2.1" fill="#1B1F2A" />
      ))}
      {!value && <text x="12" y="15.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="#1B1F2A" fontFamily="Inter, sans-serif">?</text>}
    </svg>
  );
}
