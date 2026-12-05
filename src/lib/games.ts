/* Pure game logic shared by the screens and the tests. */

/** Small deterministic random generator so every device builds the same loto card. */
export function seededRandom(seedText: string): () => number {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Loto card: 3 rows x 9 columns, 5 numbers per row, column c holds 10c+1..10c+10 (last column 81..90). */
export type LotoCard = (number | null)[][];

export function lotoCard(gameId: string, uid: string): LotoCard {
  const rnd = seededRandom(`${gameId}:${uid}`);
  const pick = <T,>(arr: T[], n: number): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, n);
  };
  // Choose which 5 columns each row fills, making sure every column is used at least once.
  for (let attempt = 0; attempt < 200; attempt++) {
    const rows = [0, 1, 2].map(() => pick([0, 1, 2, 3, 4, 5, 6, 7, 8], 5).sort((a, b) => a - b));
    const used = new Set(rows.flat());
    if (used.size < 9) continue;
    const card: LotoCard = [0, 1, 2].map(() => Array<number | null>(9).fill(null));
    for (let c = 0; c < 9; c++) {
      const inCol = rows.map((r, i) => (r.includes(c) ? i : -1)).filter((i) => i >= 0);
      const lo = c === 0 ? 1 : c * 10;
      const hi = c === 8 ? 90 : c * 10 + 9;
      const range = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
      const nums = pick(range, inCol.length).sort((a, b) => a - b);
      inCol.forEach((row, k) => (card[row][c] = nums[k]));
    }
    return card;
  }
  throw new Error('Could not build a card');
}

export function lotoNumbers(card: LotoCard): number[] {
  return card.flat().filter((n): n is number => n != null);
}

export function hasQuine(card: LotoCard, drawn: number[]): boolean {
  const set = new Set(drawn);
  return card.some((row) => row.filter((n): n is number => n != null).every((n) => set.has(n)));
}

export function hasCarton(card: LotoCard, drawn: number[]): boolean {
  const set = new Set(drawn);
  return lotoNumbers(card).every((n) => set.has(n));
}

/** Next number to draw: random among the numbers not drawn yet. */
export function nextDraw(drawn: number[], rnd: () => number = Math.random): number | null {
  const left = Array.from({ length: 90 }, (_, i) => i + 1).filter((n) => !drawn.includes(n));
  if (left.length === 0) return null;
  return left[Math.floor(rnd() * left.length)];
}

/* Morpion (tic-tac-toe) */
export type Cell = 'X' | 'O' | '';
const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export function morpionWinner(board: Cell[]): { winner: 'X' | 'O' | 'draw' | null; line: number[] | null } {
  for (const l of LINES) {
    const [a, b, c] = l;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return { winner: board[a] as 'X' | 'O', line: l };
  }
  if (board.every((c) => c)) return { winner: 'draw', line: null };
  return { winner: null, line: null };
}

export function morpionTurn(board: Cell[]): 'X' | 'O' {
  const x = board.filter((c) => c === 'X').length;
  const o = board.filter((c) => c === 'O').length;
  return x <= o ? 'X' : 'O';
}

/* Chess clock */
export const CHESS_CLOCK_MS = 10 * 60 * 1000;

/** Remaining time for each side, counting the running clock since the last move. */
export function chessClocks(whiteMs: number, blackMs: number, turn: 'w' | 'b', lastMoveAt: number | null, running: boolean, now = Date.now()) {
  const spent = running && lastMoveAt != null ? Math.max(0, now - lastMoveAt) : 0;
  return {
    white: Math.max(0, turn === 'w' ? whiteMs - spent : whiteMs),
    black: Math.max(0, turn === 'b' ? blackMs - spent : blackMs),
  };
}

export function clockText(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const POINTS = { chessWin: 30, chessDraw: 10, morpionWin: 10, lotoQuine: 10, lotoCarton: 30 } as const;

/** "2026-12" */
export function monthKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** The Sunday that starts the game week, as "2026-11-29". */
export function weekKey(d = new Date()): string {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
  return `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
}

/** Time left until Saturday 23:59:59 local time. */
export function weekEndsIn(d = new Date()): number {
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (6 - d.getDay()), 23, 59, 59);
  return end.getTime() - d.getTime();
}
