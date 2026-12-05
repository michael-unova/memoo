import { memo, useMemo } from 'react';
import { COLS, ROWS, at, strong, xy, type Cell, type FMove, type Side } from '../lib/fanorona';

export const FANO_COLORS: Record<Side, string> = { a: '#0E7C66', b: '#C2410C' };
const S = 40; // spacing between points in SVG units
const M = 22; // margin
const W = M * 2 + S * (COLS - 1);
const H = M * 2 + S * (ROWS - 1);
const P = (i: number) => {
  const { x, y } = xy(i);
  return { x: M + x * S, y: M + y * S };
};

const Lines = memo(function Lines() {
  const lines: [number, number, number, number][] = [];
  for (let y = 0; y < ROWS; y++) lines.push([M, M + y * S, M + (COLS - 1) * S, M + y * S]);
  for (let x = 0; x < COLS; x++) lines.push([M + x * S, M, M + x * S, M + (ROWS - 1) * S]);
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      if (!strong(at(x, y))) continue;
      for (const [dx, dy] of [
        [1, 1],
        [1, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < COLS && ny >= 0 && ny < ROWS) lines.push([M + x * S, M + y * S, M + nx * S, M + ny * S]);
      }
    }
  return (
    <g>
      <rect width={W} height={H} rx="16" fill="#E9D8B4" />
      {lines.map(([x1, y1, x2, y2], i) => (
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#7A5A2E" strokeWidth="1.6" strokeLinecap="round" />
      ))}
      {Array.from({ length: COLS * ROWS }, (_, i) => {
        const p = P(i);
        return <circle key={i} cx={p.x} cy={p.y} r="3" fill="#7A5A2E" />;
      })}
    </g>
  );
});

interface Props {
  board: Cell[];
  /** My side, to colour hints (null when watching). */
  side: Side | null;
  selected: number | null;
  movable: Set<number>;
  moves: FMove[];
  lastMove: { from: number; to: number; captured: number[] } | null;
  flip?: boolean;
  onTap?: (i: number) => void;
  /** Pieces that the chosen move would take, shown with a red cross. */
  preview?: number[];
}

export function FanoronaBoard({ board, side, selected, movable, moves, lastMove, flip = false, onTap, preview = [] }: Props) {
  const targets = useMemo(() => {
    const m = new Map<number, FMove[]>();
    if (selected == null) return m;
    for (const mv of moves) if (mv.from === selected) m.set(mv.to, [...(m.get(mv.to) ?? []), mv]);
    return m;
  }, [moves, selected]);
  const view = (i: number) => (flip ? COLS * ROWS - 1 - i : i);
  const pt = (i: number) => P(view(i));
  const mine = side ? FANO_COLORS[side] : '#1B1F2A';

  return (
    <svg className="fano-board" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Fanorona board">
      <Lines />
      {lastMove && (
        <line x1={pt(lastMove.from).x} y1={pt(lastMove.from).y} x2={pt(lastMove.to).x} y2={pt(lastMove.to).y} stroke="#1B1F2A" strokeOpacity="0.28" strokeWidth="6" strokeLinecap="round" />
      )}
      {lastMove?.captured.map((i) => (
        <circle key={`c${i}`} cx={pt(i).x} cy={pt(i).y} r="7" fill="none" stroke="#1B1F2A" strokeOpacity="0.25" strokeWidth="1.5" strokeDasharray="3 3" />
      ))}
      {board.map((cell, i) => {
        const p = pt(i);
        const can = movable.has(i);
        const isSel = selected === i;
        const target = targets.get(i);
        return (
          <g key={i} className="fano-point" onClick={onTap ? () => onTap(i) : undefined} role={onTap && (can || target) ? 'button' : undefined} aria-label={target ? `Move here` : can ? 'Select this piece' : undefined}>
            <circle cx={p.x} cy={p.y} r={S / 2} fill="transparent" />
            {target && (
              <circle cx={p.x} cy={p.y} r="12" fill={mine} fillOpacity="0.22" stroke={mine} strokeWidth="2" strokeDasharray="4 3" className="fano-target" />
            )}
            {cell && (
              <g className="fano-piece">
                {isSel && <circle cx={p.x} cy={p.y} r="18" fill={FANO_COLORS[cell]} fillOpacity="0.25" />}
                {can && !isSel && <circle cx={p.x} cy={p.y} r="16" fill="none" stroke={FANO_COLORS[cell]} strokeWidth="2" strokeDasharray="3 3" />}
                <circle cx={p.x} cy={p.y + 1.6} r="12.5" fill="rgba(0,0,0,0.22)" />
                <circle cx={p.x} cy={p.y} r="12.5" fill={FANO_COLORS[cell]} stroke="#fff" strokeWidth="2.2" />
                {preview.includes(i) && (
                  <>
                    <circle cx={p.x} cy={p.y} r="17" fill="none" stroke="#D9443A" strokeWidth="2.6" strokeDasharray="4 3" />
                    <path d={`M${p.x - 5} ${p.y - 5}l10 10M${p.x + 5} ${p.y - 5}l-10 10`} stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
                  </>
                )}
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
