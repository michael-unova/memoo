/* Dominoes (double-six), block game with drawing, for 2 to 4 players or 2 vs 2. */

export type DomPace = 'live' | 'async';

/** The 28 tiles: id -> [low, high]. */
export const TILES: [number, number][] = (() => {
  const t: [number, number][] = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) t.push([a, b]);
  return t;
})();

export const LIVE_TURN_MS = 20_000;
export const TARGET = 100;

export interface Placed {
  id: number;
  /** Pip on the left side as laid on the table. */
  l: number;
  /** Pip on the right side. */
  r: number;
}

export interface RoundResult {
  /** Who went out, or null when the game was blocked. */
  out: string | null;
  /** Winners of the round (one player, or two partners). Empty on a blocked tie. */
  winners: string[];
  points: number;
  /** Pips left in each hand at the end of the round. */
  left: Record<string, number>;
}

export interface DomState {
  order: string[];
  teams: boolean;
  pace: DomPace;
  /** 1 round only (quick) or first to TARGET (classic). */
  quick: boolean;
  watchers: boolean;
  hands: Record<string, number[]>;
  pile: number[];
  line: Placed[];
  turn: number;
  passes: number;
  round: number;
  /** Score per side: player uid, or "A" / "B" for teams. */
  scores: Record<string, number>;
  lastMove: { uid: string; id: number | null; side: 'l' | 'r' | null; drew: number } | null;
  lastRound: RoundResult | null;
  /** Round finished, waiting for the next deal. */
  between: boolean;
  /** Final ranking when the game is over. */
  winners: string[];
  over: boolean;
  turnStartedAt: number;
  left: string[];
  /** Fun facts for the end screen. */
  facts: Record<string, { out: number; blocks: number; best: number }>;
}

export function pips(id: number): number {
  const [a, b] = TILES[id];
  return a + b;
}

export function handPips(ids: number[]): number {
  return ids.reduce((s, id) => s + pips(id), 0);
}

export function sideOf(s: Pick<DomState, 'teams' | 'order'>, uid: string): string {
  if (!s.teams) return uid;
  return s.order.indexOf(uid) % 2 === 0 ? 'A' : 'B';
}

export function partnerOf(s: DomState, uid: string): string | null {
  if (!s.teams) return null;
  return s.order[(s.order.indexOf(uid) + 2) % 4] ?? null;
}

export function sideMembers(s: DomState, side: string): string[] {
  return s.teams ? s.order.filter((u) => sideOf(s, u) === side) : [side];
}

export function current(s: DomState): string {
  return s.order[s.turn] ?? s.order[0];
}

export function ends(s: DomState): [number, number] | null {
  if (s.line.length === 0) return null;
  return [s.line[0].l, s.line[s.line.length - 1].r];
}

/** Which ends a tile fits: 'l', 'r', both, or none. An empty table accepts anything. */
export function fits(s: DomState, id: number): ('l' | 'r')[] {
  const e = ends(s);
  if (!e) return ['r'];
  const [a, b] = TILES[id];
  const out: ('l' | 'r')[] = [];
  if (a === e[0] || b === e[0]) out.push('l');
  if (a === e[1] || b === e[1]) out.push('r');
  // Both ends showing the same number: one choice is enough.
  if (out.length === 2 && e[0] === e[1]) return ['r'];
  return out;
}

export function playable(s: DomState, uid: string): number[] {
  return (s.hands[uid] ?? []).filter((id) => fits(s, id).length > 0);
}

/* Dealing */

export function shuffle<T>(a: T[], rnd: () => number = Math.random): T[] {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
}

function deal(order: string[], rnd: () => number): { hands: Record<string, number[]>; pile: number[] } {
  const all = shuffle(TILES.map((_, i) => i), rnd);
  const hands: Record<string, number[]> = {};
  order.forEach((u, i) => (hands[u] = all.slice(i * 7, i * 7 + 7)));
  return { hands, pile: all.slice(order.length * 7) };
}

/** Who opens the first round: the highest double, otherwise the heaviest tile. */
function opener(order: string[], hands: Record<string, number[]>): number {
  let best = -1;
  let who = 0;
  order.forEach((u, i) => {
    for (const id of hands[u]) {
      const [a, b] = TILES[id];
      const v = a === b ? 100 + a : a + b;
      if (v > best) {
        best = v;
        who = i;
      }
    }
  });
  return who;
}

export function newDominoes(order: string[], opts: { teams: boolean; pace: DomPace; quick: boolean; watchers: boolean }, now: number, rnd: () => number = Math.random): DomState {
  const teams = opts.teams && order.length === 4;
  const { hands, pile } = deal(order, rnd);
  const scores: Record<string, number> = {};
  (teams ? ['A', 'B'] : order).forEach((k) => (scores[k] = 0));
  const facts: DomState['facts'] = {};
  order.forEach((u) => (facts[u] = { out: 0, blocks: 0, best: 0 }));
  return {
    order,
    teams,
    pace: opts.pace,
    quick: opts.quick,
    watchers: opts.watchers,
    hands,
    pile,
    line: [],
    turn: opener(order, hands),
    passes: 0,
    round: 1,
    scores,
    lastMove: null,
    lastRound: null,
    between: false,
    winners: [],
    over: false,
    turnStartedAt: now,
    left: [],
    facts,
  };
}

export function readDominoes(raw: Record<string, unknown>): DomState | null {
  const order = Array.isArray(raw.order) ? raw.order.filter((x): x is string => typeof x === 'string') : [];
  if (order.length < 2 || !raw.hands) return null;
  const nums = (v: unknown) => (Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number') : []);
  const hands: Record<string, number[]> = {};
  for (const u of order) hands[u] = nums((raw.hands as Record<string, unknown>)[u]);
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const scores: Record<string, number> = {};
  if (raw.scores && typeof raw.scores === 'object') for (const [k, v] of Object.entries(raw.scores as Record<string, unknown>)) scores[k] = Number(v) || 0;
  return {
    order,
    teams: raw.teams === true,
    pace: raw.pace === 'async' ? 'async' : 'live',
    quick: raw.quick === true,
    watchers: raw.watchers !== false,
    hands,
    pile: nums(raw.pile),
    line: Array.isArray(raw.line) ? (raw.line as Placed[]).filter((p) => p && typeof p.id === 'number') : [],
    turn: Number(raw.turn) || 0,
    passes: Number(raw.passes) || 0,
    round: Number(raw.round) || 1,
    scores,
    lastMove: (raw.lastMove as DomState['lastMove']) ?? null,
    lastRound: (raw.lastRound as RoundResult) ?? null,
    between: raw.between === true,
    winners: strs(raw.winners),
    over: raw.over === true,
    turnStartedAt: Number(raw.turnStartedAt) || 0,
    left: strs(raw.left),
    facts: (raw.facts as DomState['facts']) ?? {},
  };
}

/* Playing */

function active(s: DomState): string[] {
  return s.order.filter((u) => !s.left.includes(u));
}

function nextTurn(s: DomState, from: number): number {
  for (let k = 1; k <= s.order.length; k++) {
    const i = (from + k) % s.order.length;
    if (!s.left.includes(s.order[i])) return i;
  }
  return from;
}

function endRound(s: DomState, out: string | null, now: number): DomState {
  const left: Record<string, number> = {};
  for (const u of s.order) left[u] = handPips(s.hands[u] ?? []);
  let winnerSide: string | null = null;
  if (out) winnerSide = sideOf(s, out);
  else {
    // Blocked: the side with the fewest pips wins, a tie scores nothing.
    const totals = new Map<string, number>();
    for (const u of active(s)) totals.set(sideOf(s, u), (totals.get(sideOf(s, u)) ?? 0) + left[u]);
    const sorted = [...totals.entries()].sort((a, b) => a[1] - b[1]);
    if (sorted.length && (sorted.length === 1 || sorted[0][1] < sorted[1][1])) winnerSide = sorted[0][0];
  }
  const winners = winnerSide ? sideMembers(s, winnerSide).filter((u) => !s.left.includes(u)) : [];
  const points = winnerSide ? s.order.filter((u) => sideOf(s, u) !== winnerSide).reduce((sum, u) => sum + left[u], 0) : 0;
  const scores = { ...s.scores };
  if (winnerSide) scores[winnerSide] = (scores[winnerSide] ?? 0) + points;
  const facts = { ...s.facts };
  if (out) facts[out] = { ...(facts[out] ?? { out: 0, blocks: 0, best: 0 }), out: (facts[out]?.out ?? 0) + 1 };
  for (const u of winners) facts[u] = { ...(facts[u] ?? { out: 0, blocks: 0, best: 0 }), best: Math.max(facts[u]?.best ?? 0, points) };
  const lastRound: RoundResult = { out, winners, points, left };
  const decided = s.quick ? !!winnerSide : Object.values(scores).some((v) => v >= TARGET);
  if (decided) {
    const top = Object.entries(scores).sort((a, b) => b[1] - a[1])[0][0];
    return { ...s, scores, facts, lastRound, between: false, over: true, winners: sideMembers(s, top).filter((u) => !s.left.includes(u)), turnStartedAt: now };
  }
  return { ...s, scores, facts, lastRound, between: true, turnStartedAt: now };
}

/** Plays a tile on one end. */
export function applyPlay(s: DomState, uid: string, id: number, side: 'l' | 'r', now: number): DomState {
  if (s.over || s.between || current(s) !== uid) return s;
  const hand = s.hands[uid] ?? [];
  if (!hand.includes(id)) return s;
  const can = fits(s, id);
  if (!can.includes(side)) {
    if (can.length === 1) side = can[0];
    else return s;
  }
  const [a, b] = TILES[id];
  const line = [...s.line];
  if (line.length === 0) line.push({ id, l: a, r: b });
  else if (side === 'l') {
    const e = line[0].l;
    line.unshift(b === e ? { id, l: a, r: b } : { id, l: b, r: a });
  } else {
    const e = line[line.length - 1].r;
    line.push(a === e ? { id, l: a, r: b } : { id, l: b, r: a });
  }
  const hands = { ...s.hands, [uid]: hand.filter((x) => x !== id) };
  const next: DomState = { ...s, hands, line, passes: 0, lastMove: { uid, id, side, drew: s.lastMove?.uid === uid && s.lastMove.id === null ? s.lastMove.drew : 0 } };
  if (hands[uid].length === 0) return endRound(next, uid, now);
  // Count blocks for fun facts: the next player cannot play.
  const after = { ...next, turn: nextTurn(next, s.turn) };
  const nu = current(after);
  const facts = { ...next.facts };
  if (playable(after, nu).length === 0 && after.pile.length === 0 && sideOf(s, nu) !== sideOf(s, uid)) facts[uid] = { ...(facts[uid] ?? { out: 0, blocks: 0, best: 0 }), blocks: (facts[uid]?.blocks ?? 0) + 1 };
  return { ...after, facts, turnStartedAt: now };
}

/** The player cannot play: draw until a tile fits (or the pile is empty), and pass if still stuck. */
export function applyDrawOrPass(s: DomState, uid: string, now: number): DomState {
  if (s.over || s.between || current(s) !== uid || playable(s, uid).length > 0) return s;
  let hand = [...(s.hands[uid] ?? [])];
  const pile = [...s.pile];
  let drew = 0;
  while (pile.length) {
    const id = pile.shift()!;
    hand = [...hand, id];
    drew++;
    if (fits(s, id).length) break;
  }
  const next: DomState = { ...s, hands: { ...s.hands, [uid]: hand }, pile };
  if (playable(next, uid).length > 0) return { ...next, lastMove: { uid, id: null, side: null, drew }, turnStartedAt: now };
  const passes = s.passes + 1;
  const passed: DomState = { ...next, passes, lastMove: { uid, id: null, side: null, drew }, turn: nextTurn(next, s.turn), turnStartedAt: now };
  if (passes >= active(s).length) return endRound(passed, null, now);
  return passed;
}

/** Deals the next round; the last winner (or the next player after a tie) opens. */
export function nextRound(s: DomState, now: number, rnd: () => number = Math.random): DomState {
  if (!s.between || s.over) return s;
  const order = s.order;
  const live = order.filter((u) => !s.left.includes(u));
  const { hands, pile } = deal(order, rnd);
  for (const u of s.left) {
    pile.push(...hands[u]);
    hands[u] = [];
  }
  const w = s.lastRound?.out ?? s.lastRound?.winners[0];
  const turn = w && live.includes(w) ? order.indexOf(w) : nextTurn(s, s.turn);
  return { ...s, hands, pile, line: [], passes: 0, round: s.round + 1, lastMove: null, between: false, turn, turnStartedAt: now };
}

/** A player leaves: their tiles go to the pile and the game continues if possible. */
export function applyLeave(s: DomState, uid: string, now: number): DomState {
  if (s.over || s.left.includes(uid) || !s.order.includes(uid)) return s;
  const left = [...s.left, uid];
  const next: DomState = { ...s, left, pile: [...s.pile, ...(s.hands[uid] ?? [])], hands: { ...s.hands, [uid]: [] } };
  const sides = new Set(next.order.filter((u) => !left.includes(u)).map((u) => sideOf(next, u)));
  if (sides.size < 2) {
    const side = [...sides][0];
    return { ...next, over: true, between: false, winners: side ? sideMembers(next, side).filter((u) => !left.includes(u)) : [], turnStartedAt: now };
  }
  if (current(s) === uid) return { ...next, turn: nextTurn(next, s.turn), passes: 0, turnStartedAt: now };
  return next;
}

/** Autopilot: the heaviest playable tile, or draw/pass. */
export function autoMove(s: DomState, uid: string, now: number): DomState {
  const can = playable(s, uid);
  if (can.length === 0) return applyDrawOrPass(s, uid, now);
  const id = can.reduce((best, x) => (pips(x) > pips(best) ? x : best), can[0]);
  return applyPlay(s, uid, id, fits(s, id)[0], now);
}

/** Weekly ranking points: 3 for each winner. */
export function dominoPoints(s: DomState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const u of s.winners) out[u] = 3;
  return out;
}
