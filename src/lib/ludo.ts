/* Ludo rules, shared by the game screen, the data layer and the tests. */

export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';
export type LudoPace = 'live' | 'async';

export const LUDO_COLORS: Record<LudoColor, { main: string; soft: string; name: string }> = {
  red: { main: '#D9443A', soft: '#FBE1DE', name: 'Red' },
  green: { main: '#1E9E6A', soft: '#D7F0E4', name: 'Green' },
  yellow: { main: '#E0A81E', soft: '#FBF0CF', name: 'Yellow' },
  blue: { main: '#2F6FD6', soft: '#DCE7F8', name: 'Blue' },
};

/** Where each colour enters the shared track (index on the 52-cell loop). */
export const START: Record<LudoColor, number> = { red: 0, green: 13, yellow: 26, blue: 39 };
/** Start cells and stars: nobody can be captured there. */
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export const YARD = -1;
/** 0..50 on the shared track, 51..55 in the home column, 56 finished. */
export const HOME = 56;
export const LIVE_TURN_MS = 20_000;

export interface LudoMove {
  uid: string;
  token: number;
  from: number;
  to: number;
  captured: { uid: string; token: number; pos: number }[];
}

export interface LudoMoment {
  by: string;
  victim: string;
  /** How far the captured token had travelled (0..50). */
  pos: number;
}

export interface LudoState {
  tokensPer: 2 | 4;
  teams: boolean;
  pace: LudoPace;
  watchers: boolean;
  order: string[];
  colors: Record<string, LudoColor>;
  tokens: Record<string, number[]>;
  turn: number;
  dice: number | null;
  sixes: number;
  lastRoll: { uid: string; value: number; at: number } | null;
  lastMove: LudoMove | null;
  /** Players with every token home, in finishing order. */
  finished: string[];
  /** Players who left during the game. */
  left: string[];
  /** Final ranking once the game is over. */
  ranking: string[];
  moment: LudoMoment | null;
  turnStartedAt: number;
  note: string;
}

/* Board geometry on a 15 x 15 grid: [row, col]. */

function buildTrack(): [number, number][] {
  const t: [number, number][] = [];
  for (let c = 1; c <= 5; c++) t.push([6, c]);
  for (let r = 5; r >= 0; r--) t.push([r, 6]);
  t.push([0, 7]);
  for (let r = 0; r <= 5; r++) t.push([r, 8]);
  for (let c = 9; c <= 14; c++) t.push([6, c]);
  t.push([7, 14]);
  for (let c = 14; c >= 9; c--) t.push([8, c]);
  for (let r = 9; r <= 14; r++) t.push([r, 8]);
  t.push([14, 7]);
  for (let r = 14; r >= 9; r--) t.push([r, 6]);
  for (let c = 5; c >= 0; c--) t.push([8, c]);
  t.push([7, 0]);
  t.push([6, 0]);
  return t;
}

export const TRACK: [number, number][] = buildTrack();

export const HOME_COLUMN: Record<LudoColor, [number, number][]> = {
  red: [1, 2, 3, 4, 5].map((c) => [7, c] as [number, number]),
  green: [1, 2, 3, 4, 5].map((r) => [r, 7] as [number, number]),
  yellow: [13, 12, 11, 10, 9].map((c) => [7, c] as [number, number]),
  blue: [13, 12, 11, 10, 9].map((r) => [r, 7] as [number, number]),
};

/** Top-left cell of each colour's yard (6 x 6). */
export const YARD_ORIGIN: Record<LudoColor, [number, number]> = { red: [0, 0], green: [0, 9], yellow: [9, 9], blue: [9, 0] };

/** Where a finished token rests, inside its colour's triangle. */
const FINISH_SPOT: Record<LudoColor, [number, number]> = { red: [7.5, 6.55], green: [6.55, 7.5], yellow: [7.5, 8.45], blue: [8.45, 7.5] };

export function absIndex(color: LudoColor, pos: number): number {
  return pos >= 0 && pos <= 50 ? (START[color] + pos) % 52 : -1;
}

/** Centre of a token in grid units (x = column + 0.5, y = row + 0.5). */
export function tokenSpot(color: LudoColor, pos: number, token: number): { x: number; y: number } {
  if (pos === YARD) {
    const [r0, c0] = YARD_ORIGIN[color];
    const dx = token % 2 === 0 ? 2 : 4;
    const dy = token < 2 ? 2 : 4;
    return { x: c0 + dx, y: r0 + dy };
  }
  if (pos >= HOME) {
    const [y, x] = FINISH_SPOT[color];
    const off = (token - 1.5) * 0.28;
    return color === 'red' || color === 'yellow' ? { x, y: y + off } : { x: x + off, y };
  }
  if (pos >= 51) {
    const [r, c] = HOME_COLUMN[color][pos - 51];
    return { x: c + 0.5, y: r + 0.5 };
  }
  const [r, c] = TRACK[absIndex(color, pos)];
  return { x: c + 0.5, y: r + 0.5 };
}

/* Setup */

export function colorsFor(players: number): LudoColor[] {
  if (players <= 2) return ['red', 'yellow'];
  if (players === 3) return ['red', 'green', 'yellow'];
  return ['red', 'green', 'yellow', 'blue'];
}

export function newLudo(order: string[], opts: { tokensPer: 2 | 4; teams: boolean; pace: LudoPace; watchers: boolean }, now: number): LudoState {
  const palette = colorsFor(order.length);
  const colors: Record<string, LudoColor> = {};
  const tokens: Record<string, number[]> = {};
  order.forEach((u, i) => {
    colors[u] = palette[i];
    tokens[u] = Array(opts.tokensPer).fill(YARD);
  });
  return {
    tokensPer: opts.tokensPer,
    teams: opts.teams && order.length === 4,
    pace: opts.pace,
    watchers: opts.watchers,
    order,
    colors,
    tokens,
    turn: 0,
    dice: null,
    sixes: 0,
    lastRoll: null,
    lastMove: null,
    finished: [],
    left: [],
    ranking: [],
    moment: null,
    turnStartedAt: now,
    note: '',
  };
}

/** Reads a stored state defensively (older or partial docs never crash the screen). */
export function readLudo(raw: Record<string, unknown>): LudoState | null {
  const order = Array.isArray(raw.order) ? raw.order.filter((x): x is string => typeof x === 'string') : [];
  if (order.length < 2) return null;
  const colors = (raw.colors ?? {}) as Record<string, LudoColor>;
  const tokensRaw = (raw.tokens ?? {}) as Record<string, unknown>;
  const tokensPer = raw.tokensPer === 2 ? 2 : 4;
  const tokens: Record<string, number[]> = {};
  for (const u of order) {
    const t = Array.isArray(tokensRaw[u]) ? (tokensRaw[u] as unknown[]).map((n) => (typeof n === 'number' ? n : YARD)) : [];
    tokens[u] = Array.from({ length: tokensPer }, (_, i) => t[i] ?? YARD);
  }
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  return {
    tokensPer,
    teams: raw.teams === true,
    pace: raw.pace === 'async' ? 'async' : 'live',
    watchers: raw.watchers !== false,
    order,
    colors,
    tokens,
    turn: typeof raw.turn === 'number' ? raw.turn : 0,
    dice: typeof raw.dice === 'number' ? raw.dice : null,
    sixes: typeof raw.sixes === 'number' ? raw.sixes : 0,
    lastRoll: (raw.lastRoll as LudoState['lastRoll']) ?? null,
    lastMove: (raw.lastMove as LudoMove) ?? null,
    finished: strs(raw.finished),
    left: strs(raw.left),
    ranking: strs(raw.ranking),
    moment: (raw.moment as LudoMoment) ?? null,
    turnStartedAt: typeof raw.turnStartedAt === 'number' ? raw.turnStartedAt : 0,
    note: typeof raw.note === 'string' ? raw.note : '',
  };
}

/* Rules */

export function teamOf(s: LudoState, uid: string): number {
  return s.order.indexOf(uid) % 2;
}

export function partnerOf(s: LudoState, uid: string): string | null {
  if (!s.teams) return null;
  const i = s.order.indexOf(uid);
  return s.order[(i + 2) % 4] ?? null;
}

function sameSide(s: LudoState, a: string, b: string): boolean {
  return a === b || (s.teams && teamOf(s, a) === teamOf(s, b));
}

export function current(s: LudoState): string {
  return s.order[s.turn] ?? s.order[0];
}

export function allHome(s: LudoState, uid: string): boolean {
  return (s.tokens[uid] ?? []).every((p) => p >= HOME);
}

function active(s: LudoState, uid: string): boolean {
  return !s.finished.includes(uid) && !s.left.includes(uid);
}

export function targetOf(pos: number, dice: number): number | null {
  if (pos >= HOME) return null;
  if (pos === YARD) return dice === 6 ? 0 : null;
  const to = pos + dice;
  return to <= HOME ? to : null;
}

export function legalMoves(s: LudoState, uid: string, dice: number): number[] {
  return (s.tokens[uid] ?? []).map((p, i) => (targetOf(p, dice) == null ? -1 : i)).filter((i) => i >= 0);
}

/** Tokens of other sides that a move to `to` would send home. */
export function capturesAt(s: LudoState, uid: string, to: number): { uid: string; token: number; pos: number }[] {
  if (to < 0 || to > 50) return [];
  const color = s.colors[uid];
  const abs = absIndex(color, to);
  if (SAFE.has(abs)) return [];
  const out: { uid: string; token: number; pos: number }[] = [];
  for (const other of s.order) {
    if (sameSide(s, uid, other) || s.left.includes(other)) continue;
    (s.tokens[other] ?? []).forEach((p, i) => {
      if (p >= 0 && p <= 50 && absIndex(s.colors[other], p) === abs) out.push({ uid: other, token: i, pos: p });
    });
  }
  return out;
}

export type MoveHint = 'capture' | 'home' | 'safe' | 'out' | 'move';

export function hintFor(s: LudoState, uid: string, token: number, dice: number): MoveHint {
  const from = s.tokens[uid]?.[token] ?? YARD;
  const to = targetOf(from, dice);
  if (to == null) return 'move';
  if (capturesAt(s, uid, to).length) return 'capture';
  if (to === HOME) return 'home';
  if (from === YARD) return 'out';
  if (to > 50 || SAFE.has(absIndex(s.colors[uid], to))) return 'safe';
  return 'move';
}

/** Ranking of everyone, best first, once the game is decided. */
function finalRanking(s: LudoState): string[] {
  const rest = s.order.filter((u) => !s.finished.includes(u) && !s.left.includes(u));
  rest.sort((a, b) => progress(s, b) - progress(s, a));
  return [...s.finished, ...rest, ...s.left.filter((u) => !s.finished.includes(u))];
}

export function progress(s: LudoState, uid: string): number {
  return (s.tokens[uid] ?? []).reduce((sum, p) => sum + (p === YARD ? 0 : p + 1), 0);
}

/** Who won: everyone ranked first (both partners in teams). */
export function winnersOf(s: LudoState): string[] {
  if (s.ranking.length === 0) return [];
  const first = s.ranking[0];
  return s.teams ? s.order.filter((u) => sameSide(s, u, first)) : [first];
}

function teamDone(s: LudoState, team: number): boolean {
  const members = s.order.filter((u) => teamOf(s, u) === team && !s.left.includes(u));
  return members.length > 0 && members.every((u) => s.finished.includes(u));
}

function teamGone(s: LudoState, team: number): boolean {
  return s.order.filter((u) => teamOf(s, u) === team).every((u) => s.left.includes(u));
}

function isOver(s: LudoState): boolean {
  if (s.teams) return teamDone(s, 0) || teamDone(s, 1) || teamGone(s, 0) || teamGone(s, 1);
  return s.order.filter((u) => active(s, u)).length <= 1;
}

function teamRanking(s: LudoState): string[] {
  const winTeam = teamDone(s, 0) ? 0 : teamDone(s, 1) ? 1 : teamGone(s, 0) ? 1 : 0;
  const winners = s.order.filter((u) => teamOf(s, u) === winTeam);
  return [...winners, ...s.order.filter((u) => !winners.includes(u))];
}

function nextTurn(s: LudoState, from: number): number {
  for (let k = 1; k <= s.order.length; k++) {
    const i = (from + k) % s.order.length;
    if (active(s, s.order[i])) return i;
  }
  return from;
}

function finish(s: LudoState): LudoState {
  return { ...s, dice: null, ranking: s.teams ? teamRanking(s) : finalRanking(s) };
}

/** The player rolls. Returns the new state; passes the turn when no token can move. */
export function applyRoll(s: LudoState, uid: string, value: number, now: number): LudoState {
  if (current(s) !== uid || s.dice != null || s.ranking.length) return s;
  const sixes = value === 6 ? s.sixes + 1 : 0;
  const lastRoll = { uid, value, at: now };
  if (sixes >= 3) {
    return { ...s, dice: null, sixes: 0, lastRoll, turn: nextTurn(s, s.turn), turnStartedAt: now, note: 'three-sixes' };
  }
  if (legalMoves(s, uid, value).length === 0) {
    return { ...s, dice: null, sixes: 0, lastRoll, turn: nextTurn(s, s.turn), turnStartedAt: now, note: 'no-move' };
  }
  return { ...s, dice: value, sixes, lastRoll, turnStartedAt: now, note: '' };
}

/** The player moves one token with the rolled dice. */
export function applyMove(s: LudoState, uid: string, token: number, now: number): LudoState {
  const dice = s.dice;
  if (dice == null || current(s) !== uid) return s;
  const from = s.tokens[uid]?.[token];
  if (from == null) return s;
  const to = targetOf(from, dice);
  if (to == null) return s;
  const captured = capturesAt(s, uid, to);
  const tokens: Record<string, number[]> = {};
  for (const u of s.order) tokens[u] = [...(s.tokens[u] ?? [])];
  tokens[uid][token] = to;
  captured.forEach((c) => (tokens[c.uid][c.token] = YARD));
  let moment = s.moment;
  for (const c of captured) if (!moment || c.pos > moment.pos) moment = { by: uid, victim: c.uid, pos: c.pos };
  let next: LudoState = { ...s, tokens, dice: null, lastMove: { uid, token, from, to, captured }, moment, note: captured.length ? 'capture' : to === HOME ? 'home' : '' };
  const done = next.tokens[uid].every((p) => p >= HOME);
  if (done && !next.finished.includes(uid)) next = { ...next, finished: [...next.finished, uid] };
  if (isOver(next)) return finish({ ...next, turnStartedAt: now });
  const extra = !done && (dice === 6 || captured.length > 0 || to === HOME);
  return { ...next, sixes: extra ? next.sixes : 0, turn: extra ? s.turn : nextTurn(next, s.turn), turnStartedAt: now };
}

/** A player leaves: their tokens go away and the game goes on without them. */
export function applyLeave(s: LudoState, uid: string, now: number): LudoState {
  if (!s.order.includes(uid) || s.left.includes(uid) || s.ranking.length) return s;
  const tokens = { ...s.tokens, [uid]: (s.tokens[uid] ?? []).map(() => YARD) };
  let next: LudoState = { ...s, tokens, left: [...s.left, uid] };
  if (isOver(next)) return finish({ ...next, turnStartedAt: now });
  if (current(s) === uid) next = { ...next, dice: null, sixes: 0, turn: nextTurn(next, s.turn), turnStartedAt: now };
  return next;
}

/** The move a helpful autopilot makes: capture, finish, leave the yard, then the most advanced safe step. */
export function bestToken(s: LudoState, uid: string, dice: number): number | null {
  const moves = legalMoves(s, uid, dice);
  if (moves.length === 0) return null;
  const score = (i: number) => {
    const from = s.tokens[uid][i];
    const to = targetOf(from, dice) ?? from;
    let v = 0;
    if (capturesAt(s, uid, to).length) v += 1000;
    if (to === HOME) v += 800;
    if (from === YARD) v += 600;
    if (to > 50 || SAFE.has(absIndex(s.colors[uid], to))) v += 200;
    return v + to;
  };
  return moves.reduce((best, i) => (score(i) > score(best) ? i : best), moves[0]);
}

/** Points for the weekly ranking: 3 for a win, 1 for second place with 3 or more players. */
export function ludoPoints(s: LudoState): Record<string, number> {
  const out: Record<string, number> = {};
  const winners = winnersOf(s);
  winners.forEach((u) => (out[u] = 3));
  if (!s.teams && s.order.length >= 3 && s.ranking[1] && !s.left.includes(s.ranking[1])) out[s.ranking[1]] = 1;
  return out;
}
