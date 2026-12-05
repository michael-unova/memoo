/* Fanorona, Madagascar's board game: 9 x 5 points, capture by approach or withdrawal. */

export type Side = 'a' | 'b';
export type Cell = Side | '';
export const COLS = 9;
export const ROWS = 5;
export const N = COLS * ROWS;
/** Plies without any capture before the game is called a draw. */
export const QUIET_LIMIT = 50;
export const LIVE_MOVE_MS = 3 * 60_000;

export interface Dir {
  dx: number;
  dy: number;
}

export interface FMove {
  from: number;
  to: number;
  dir: Dir;
  kind: 'approach' | 'withdrawal' | null;
  captured: number[];
}

export interface Chain {
  piece: number;
  visited: number[];
  lastDir: Dir;
}

export interface FanoronaState {
  board: Cell[];
  turn: Side;
  chain: Chain | null;
  quiet: number;
  lastMove: { from: number; to: number; captured: number[] } | null;
  moves: number;
}

export const xy = (i: number) => ({ x: i % COLS, y: Math.floor(i / COLS) });
export const at = (x: number, y: number) => y * COLS + x;
const inside = (x: number, y: number) => x >= 0 && x < COLS && y >= 0 && y < ROWS;
/** Points where x + y is even have diagonal lines too. */
export const strong = (i: number) => {
  const { x, y } = xy(i);
  return (x + y) % 2 === 0;
};

const ORTHO: Dir[] = [
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
];
const DIAG: Dir[] = [
  { dx: 1, dy: 1 },
  { dx: -1, dy: -1 },
  { dx: 1, dy: -1 },
  { dx: -1, dy: 1 },
];

export function dirsFrom(i: number): Dir[] {
  return strong(i) ? [...ORTHO, ...DIAG] : ORTHO;
}

export const other = (s: Side): Side => (s === 'a' ? 'b' : 'a');

/** Starting position: side b on the top two rows, side a on the bottom two, the middle row alternates with the centre empty. */
export function initialBoard(): Cell[] {
  const b: Cell[] = Array(N).fill('');
  for (let x = 0; x < COLS; x++) {
    b[at(x, 0)] = 'b';
    b[at(x, 1)] = 'b';
    b[at(x, 3)] = 'a';
    b[at(x, 4)] = 'a';
  }
  const middle: Cell[] = ['b', 'a', 'b', 'a', '', 'b', 'a', 'b', 'a'];
  middle.forEach((c, x) => (b[at(x, 2)] = c));
  return b;
}

export function newFanorona(): FanoronaState {
  return { board: initialBoard(), turn: 'a', chain: null, quiet: 0, lastMove: null, moves: 0 };
}

export function boardToString(b: Cell[]): string {
  return b.map((c) => c || '.').join('');
}

export function boardFromString(s: string): Cell[] {
  const out: Cell[] = Array(N).fill('');
  for (let i = 0; i < N; i++) {
    const ch = s[i];
    out[i] = ch === 'a' || ch === 'b' ? ch : '';
  }
  return out;
}

/** The contiguous line of enemy pieces starting at (x, y) and going in `d`. */
function enemyLine(board: Cell[], x: number, y: number, d: Dir, enemy: Side): number[] {
  const out: number[] = [];
  while (inside(x, y) && board[at(x, y)] === enemy) {
    out.push(at(x, y));
    x += d.dx;
    y += d.dy;
  }
  return out;
}

function sameDir(a: Dir | null | undefined, b: Dir): boolean {
  return !!a && a.dx === b.dx && a.dy === b.dy;
}

/** Every step a piece at `from` could take, with its captures (one entry per capture kind). */
function stepsFrom(board: Cell[], from: number, side: Side): FMove[] {
  const { x, y } = xy(from);
  const enemy = other(side);
  const out: FMove[] = [];
  for (const d of dirsFrom(from)) {
    const tx = x + d.dx;
    const ty = y + d.dy;
    if (!inside(tx, ty) || board[at(tx, ty)] !== '') continue;
    const to = at(tx, ty);
    const approach = enemyLine(board, tx + d.dx, ty + d.dy, d, enemy);
    const withdrawal = enemyLine(board, x - d.dx, y - d.dy, { dx: -d.dx, dy: -d.dy }, enemy);
    if (approach.length) out.push({ from, to, dir: d, kind: 'approach', captured: approach });
    if (withdrawal.length) out.push({ from, to, dir: d, kind: 'withdrawal', captured: withdrawal });
    if (!approach.length && !withdrawal.length) out.push({ from, to, dir: d, kind: null, captured: [] });
  }
  return out;
}

/** Legal moves for the side to play. Capturing is compulsory; during a chain only the same piece may capture again. */
export function legalMoves(s: FanoronaState): FMove[] {
  const side = s.turn;
  if (s.chain) {
    const c = s.chain;
    return stepsFrom(s.board, c.piece, side).filter((m) => m.kind && !c.visited.includes(m.to) && !sameDir(c.lastDir, m.dir));
  }
  const all: FMove[] = [];
  s.board.forEach((cell, i) => {
    if (cell === side) all.push(...stepsFrom(s.board, i, side));
  });
  const captures = all.filter((m) => m.kind);
  return captures.length ? captures : all;
}

export function count(board: Cell[], side: Side): number {
  return board.filter((c) => c === side).length;
}

export function applyMove(s: FanoronaState, m: FMove): FanoronaState {
  const board = [...s.board];
  board[m.to] = board[m.from];
  board[m.from] = '';
  m.captured.forEach((i) => (board[i] = ''));
  const base: FanoronaState = { ...s, board, lastMove: { from: m.from, to: m.to, captured: m.captured }, moves: s.moves + 1 };
  if (m.kind) {
    const chain: Chain = { piece: m.to, visited: [...(s.chain?.visited ?? [m.from]), m.to], lastDir: m.dir };
    const more = legalMoves({ ...base, chain, turn: s.turn });
    if (more.length && count(board, other(s.turn)) > 0) return { ...base, chain, quiet: 0 };
    return { ...base, chain: null, turn: other(s.turn), quiet: 0 };
  }
  return { ...base, chain: null, turn: other(s.turn), quiet: s.quiet + 1 };
}

/** Stops a capture chain early and hands over the turn. */
export function endChain(s: FanoronaState): FanoronaState {
  if (!s.chain) return s;
  return { ...s, chain: null, turn: other(s.turn) };
}

/** 'a' or 'b' when a side has won, 'draw', or null while the game goes on. */
export function outcome(s: FanoronaState): Side | 'draw' | null {
  if (count(s.board, 'a') === 0) return 'b';
  if (count(s.board, 'b') === 0) return 'a';
  if (!s.chain && legalMoves(s).length === 0) return other(s.turn);
  if (s.quiet >= QUIET_LIMIT) return 'draw';
  return null;
}

/** Moves grouped by piece, for highlighting what can move. */
export function movablePieces(s: FanoronaState): Set<number> {
  return new Set(legalMoves(s).map((m) => m.from));
}

/* Practice bot: takes the move that captures the most, following chains greedily. */

function chainValue(s: FanoronaState, m: FMove, depth = 0): number {
  if (!m.kind) return 0;
  const next = applyMove(s, m);
  let best = 0;
  if (next.chain && depth < 6) for (const n of legalMoves(next)) best = Math.max(best, chainValue(next, n, depth + 1));
  return m.captured.length + best;
}

/** Danger: how many of my pieces the opponent could take right after this move. */
function exposure(s: FanoronaState, m: FMove): number {
  let next = applyMove(s, m);
  if (next.chain) next = endChain(next);
  if (next.turn === s.turn) return 0;
  let worst = 0;
  for (const r of legalMoves(next)) worst = Math.max(worst, r.captured.length);
  return worst;
}

export function botMove(s: FanoronaState, level: 'easy' | 'normal', rnd: () => number = Math.random): FMove | null {
  const moves = legalMoves(s);
  if (moves.length === 0) return null;
  if (level === 'easy' && rnd() < 0.35) return moves[Math.floor(rnd() * moves.length)];
  let best: FMove[] = [];
  let bestScore = -Infinity;
  for (const m of moves) {
    const score = chainValue(s, m) * 3 - (level === 'normal' ? exposure(s, m) * 2 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = [m];
    } else if (score === bestScore) best.push(m);
  }
  return best[Math.floor(rnd() * best.length)];
}
