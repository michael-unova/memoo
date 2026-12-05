import { memo } from 'react';
import { TILES, type Placed } from '../lib/dominoes';

const PIPS: Record<number, [number, number][]> = {
  0: [],
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

function Half({ n, x, y, s }: { n: number; x: number; y: number; s: number }) {
  return (
    <>
      {PIPS[n].map(([px, py], i) => (
        <circle key={i} cx={x + s * (0.25 + px * 0.25)} cy={y + s * (0.25 + py * 0.25)} r={s * 0.085} fill="#1B1F2A" />
      ))}
    </>
  );
}

/** One domino at (x, y). `a` is the left (or top) half. */
export const Tile = memo(function Tile({ a, b, x, y, s, vertical = false, glow = false, dim = false }: { a: number; b: number; x: number; y: number; s: number; vertical?: boolean; glow?: boolean; dim?: boolean }) {
  const w = vertical ? s : 2 * s;
  const h = vertical ? 2 * s : s;
  return (
    <g opacity={dim ? 0.42 : 1}>
      {glow && <rect x={x - 3} y={y - 3} width={w + 6} height={h + 6} rx={s * 0.22 + 3} fill="none" stroke="#FBBF24" strokeWidth={3} />}
      <rect x={x} y={y + 1.5} width={w} height={h} rx={s * 0.2} fill="rgba(0,0,0,0.25)" />
      <rect x={x} y={y} width={w} height={h} rx={s * 0.2} fill="#FFFDF9" stroke="#D8D1C6" strokeWidth={1} />
      {vertical ? (
        <>
          <line x1={x + s * 0.15} y1={y + s} x2={x + s * 0.85} y2={y + s} stroke="#C9C2B6" strokeWidth={1.2} />
          <Half n={a} x={x} y={y} s={s} />
          <Half n={b} x={x} y={y + s} s={s} />
        </>
      ) : (
        <>
          <line x1={x + s} y1={y + s * 0.15} x2={x + s} y2={y + s * 0.85} stroke="#C9C2B6" strokeWidth={1.2} />
          <Half n={a} x={x} y={y} s={s} />
          <Half n={b} x={x + s} y={y} s={s} />
        </>
      )}
    </g>
  );
});

interface Spot {
  p: Placed;
  x: number;
  y: number;
  vertical: boolean;
  /** Pip drawn on the left/top half. */
  a: number;
  b: number;
}

const W = 360;
const S = 22;
const GAP = 3;
const PAD = 14;
const ROW = S * 2 + 12;

/** Lays the line out in rows that turn back at each edge, so it always fits the phone. */
export function layout(line: Placed[]): { spots: Spot[]; height: number } {
  const spots: Spot[] = [];
  let dir = 1;
  let row = 0;
  let x = PAD;
  for (const p of line) {
    const double = p.l === p.r;
    const w = double ? S : 2 * S;
    const room = dir === 1 ? W - PAD - x : x - PAD;
    if (room < w) {
      row++;
      dir = -dir;
      x = dir === 1 ? PAD : W - PAD;
    }
    const top = PAD + row * ROW + (double ? 0 : S / 2);
    const left = dir === 1 ? x : x - w;
    spots.push({ p, x: left, y: top, vertical: double, a: dir === 1 ? p.l : p.r, b: dir === 1 ? p.r : p.l });
    x = dir === 1 ? x + w + GAP : x - w - GAP;
  }
  return { spots, height: Math.max(150, PAD * 2 + (row + 1) * ROW + 26) };
}

export function DominoTable({ line, pile, glowEnds, onEnd }: { line: Placed[]; pile: number; glowEnds?: ('l' | 'r')[]; onEnd?: (side: 'l' | 'r') => void }) {
  const { spots, height } = layout(line);
  const first = spots[0];
  const last = spots[spots.length - 1];
  const ring = (sp: Spot, side: 'l' | 'r') => {
    const w = sp.vertical ? S : 2 * S;
    const h = sp.vertical ? 2 * S : S;
    return (
      <g key={side} onClick={onEnd ? () => onEnd(side) : undefined} role={onEnd ? 'button' : undefined} aria-label={side === 'l' ? 'Play on this end' : 'Play on the other end'} style={{ cursor: onEnd ? 'pointer' : undefined }}>
        <rect x={sp.x - 6} y={sp.y - 6} width={w + 12} height={h + 12} rx={9} fill="#FBBF24" fillOpacity={0.28} stroke="#FBBF24" strokeWidth={2.5} strokeDasharray="5 3" className="dom-end" />
      </g>
    );
  };
  const e = line.length ? [line[0].l, line[line.length - 1].r] : null;
  return (
    <svg className="dom-table" viewBox={`0 0 ${W} ${height}`} role="img" aria-label="Domino table">
      <rect width={W} height={height} rx={18} fill="#0A5E4D" />
      <rect x={6} y={6} width={W - 12} height={height - 12} rx={14} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={1.5} strokeDasharray="4 5" />
      {line.length === 0 && (
        <text x={W / 2} y={height / 2} textAnchor="middle" fontSize={14} fontWeight={700} fill="rgba(255,255,255,0.75)" fontFamily="Inter, sans-serif">
          The table is empty: any tile can start
        </text>
      )}
      {spots.map((sp) => (
        <Tile key={sp.p.id} a={sp.a} b={sp.b} x={sp.x} y={sp.y} s={S} vertical={sp.vertical} />
      ))}
      {glowEnds?.includes('l') && first && ring(first, 'l')}
      {glowEnds?.includes('r') && last && ring(last, 'r')}
      <text x={W / 2} y={height - 12} textAnchor="middle" fontSize={11} fontWeight={700} fill="rgba(255,255,255,0.7)" fontFamily="Inter, sans-serif">
        {e ? `Ends: ${e[0]} and ${e[1]}` : ''}
        {pile > 0 ? `${e ? ' · ' : ''}${pile} tile${pile === 1 ? '' : 's'} in the pile` : e ? ' · no pile' : ''}
      </text>
    </svg>
  );
}

/** My tiles, standing up. Playable ones lift and glow. */
export function DominoHand({ tiles, playable, selected, onTap }: { tiles: number[]; playable: number[]; selected: number | null; onTap?: (id: number) => void }) {
  const s = 24;
  const gap = 10;
  const w = Math.max(1, tiles.length) * (s + gap) + gap;
  const h = 2 * s + 26;
  return (
    <div className="dom-hand">
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="group" aria-label="My tiles">
        {tiles.map((id, i) => {
          const [a, b] = TILES[id];
          const can = playable.includes(id);
          const y = selected === id ? 2 : can ? 10 : 18;
          return (
            <g key={id} onClick={onTap && can ? () => onTap(id) : undefined} role={can ? 'button' : undefined} aria-label={can ? `Play ${a} and ${b}` : `${a} and ${b}`} style={{ cursor: can ? 'pointer' : undefined, transition: 'transform 0.2s' }}>
              <Tile a={a} b={b} x={gap + i * (s + gap)} y={y} s={s} vertical glow={can} dim={playable.length > 0 && !can} />
              {can && <rect x={gap + i * (s + gap) - 4} y={0} width={s + 8} height={h} fill="transparent" />}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function TileBacks({ n }: { n: number }) {
  return (
    <span className="tile-backs" aria-label={`${n} tiles`}>
      {Array.from({ length: Math.min(n, 10) }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

export function SmallTiles({ ids }: { ids: number[] }) {
  const s = 13;
  const w = ids.length * (2 * s + 4) + 4;
  return (
    <svg width={Math.max(10, w)} height={s + 6} viewBox={`-2 -2 ${Math.max(10, w)} ${s + 6}`} aria-hidden="true" style={{ maxWidth: '100%' }}>
      {ids.map((id, i) => (
        <Tile key={id} a={TILES[id][0]} b={TILES[id][1]} x={i * (2 * s + 4)} y={0} s={s} />
      ))}
    </svg>
  );
}
