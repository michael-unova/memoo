import { describe, expect, it } from 'vitest';
import { TILES, applyDrawOrPass, applyLeave, applyPlay, autoMove, current, ends, fits, handPips, newDominoes, nextRound, playable, readDominoes, type DomState } from './dominoes';

const id = (a: number, b: number) => TILES.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));
const opts = { teams: false, pace: 'live' as const, quick: false, watchers: true };
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function set(s: DomState, patch: Partial<DomState>): DomState {
  return { ...s, ...patch };
}

describe('dominoes', () => {
  it('has 28 tiles and deals 7 each', () => {
    expect(TILES).toHaveLength(28);
    const s = newDominoes(['a', 'b', 'c', 'd'], opts, 0, rnd);
    expect(Object.values(s.hands).every((h) => h.length === 7)).toBe(true);
    expect(s.pile).toHaveLength(0);
    const two = newDominoes(['a', 'b'], opts, 0, rnd);
    expect(two.pile).toHaveLength(14);
  });

  it('lets the highest double open', () => {
    const s = newDominoes(['a', 'b', 'c', 'd'], opts, 0, rnd);
    const holder = s.order.find((u) => s.hands[u].includes(id(6, 6)));
    expect(current(s)).toBe(holder);
  });

  it('places tiles on the right end, flipping them to match', () => {
    let s = set(newDominoes(['a', 'b'], opts, 0, rnd), { turn: 0, hands: { a: [id(5, 2), id(3, 5)], b: [id(2, 6), id(1, 1)] }, pile: [] });
    s = applyPlay(s, 'a', id(5, 2), 'r', 1);
    expect(ends(s)).toEqual([2, 5]);
    expect(fits(s, id(2, 6))).toEqual(['l']);
    s = applyPlay(s, 'b', id(2, 6), 'l', 2);
    expect(ends(s)).toEqual([6, 5]);
    expect(s.line[0]).toEqual({ id: id(2, 6), l: 6, r: 2 });
    s = applyPlay(s, 'a', id(3, 5), 'r', 3);
    expect(s.line[s.line.length - 1]).toEqual({ id: id(3, 5), l: 5, r: 3 });
  });

  it('ends the round when a player goes out and scores the others pips', () => {
    let s = set(newDominoes(['a', 'b', 'c'], opts, 0, rnd), { turn: 0, line: [{ id: id(4, 4), l: 4, r: 4 }], hands: { a: [id(4, 1)], b: [id(6, 6)], c: [id(2, 3), id(0, 0)] }, pile: [] });
    s = applyPlay(s, 'a', id(4, 1), 'r', 1);
    expect(s.lastRound?.out).toBe('a');
    expect(s.lastRound?.points).toBe(12 + 5);
    expect(s.scores.a).toBe(17);
    expect(s.between).toBe(true);
    s = nextRound(s, 2, rnd);
    expect(s.round).toBe(2);
    expect(current(s)).toBe('a');
    expect(s.line).toHaveLength(0);
  });

  it('draws until a tile fits, then lets the player play', () => {
    let s = set(newDominoes(['a', 'b'], opts, 0, rnd), { turn: 0, line: [{ id: id(6, 6), l: 6, r: 6 }], hands: { a: [id(0, 1)], b: [id(2, 2)] }, pile: [id(1, 2), id(3, 6), id(0, 0)] });
    expect(playable(s, 'a')).toEqual([]);
    s = applyDrawOrPass(s, 'a', 1);
    expect(s.hands.a).toContain(id(3, 6));
    expect(s.pile).toEqual([id(0, 0)]);
    expect(current(s)).toBe('a');
  });

  it('scores a blocked game for the lighter side', () => {
    let s = set(newDominoes(['a', 'b'], opts, 0, rnd), { turn: 0, line: [{ id: id(6, 6), l: 6, r: 6 }], hands: { a: [id(0, 1)], b: [id(2, 3)] }, pile: [] });
    s = applyDrawOrPass(s, 'a', 1);
    expect(current(s)).toBe('b');
    s = applyDrawOrPass(s, 'b', 2);
    expect(s.lastRound?.out).toBeNull();
    expect(s.lastRound?.winners).toEqual(['a']);
    expect(s.lastRound?.points).toBe(5);
  });

  it('teams share the score and win together', () => {
    const t = { ...opts, teams: true, quick: true };
    let s = newDominoes(['a', 'b', 'c', 'd'], t, 0, rnd);
    s = set(s, { turn: 2, line: [{ id: id(3, 3), l: 3, r: 3 }], hands: { a: [id(1, 1)], b: [id(6, 5)], c: [id(3, 0)], d: [id(4, 4)] } });
    s = applyPlay(s, 'c', id(3, 0), 'r', 1);
    expect(s.over).toBe(true);
    expect(s.winners.sort()).toEqual(['a', 'c']);
    expect(s.scores.A).toBe(11 + 8);
  });

  it('finishes classic games at 100', () => {
    let s = set(newDominoes(['a', 'b'], opts, 0, rnd), { turn: 0, scores: { a: 95, b: 10 }, line: [{ id: id(2, 2), l: 2, r: 2 }], hands: { a: [id(2, 0)], b: [id(6, 5)] }, pile: [] });
    s = applyPlay(s, 'a', id(2, 0), 'r', 1);
    expect(s.over).toBe(true);
    expect(s.winners).toEqual(['a']);
  });

  it('autopilot plays the heaviest tile and leaving hands the win over', () => {
    const s = set(newDominoes(['a', 'b'], opts, 0, rnd), { turn: 0, line: [{ id: id(5, 5), l: 5, r: 5 }], hands: { a: [id(5, 0), id(5, 6)], b: [id(1, 1)] }, pile: [] });
    expect(autoMove(s, 'a', 1).line.some((p) => p.id === id(5, 6))).toBe(true);
    const gone = applyLeave(s, 'b', 2);
    expect(gone.over).toBe(true);
    expect(gone.winners).toEqual(['a']);
  });

  it('reads stored data and counts pips', () => {
    expect(readDominoes({ order: ['a'] })).toBeNull();
    expect(readDominoes({ order: ['a', 'b'], hands: { a: [1], b: [] } })?.hands.b).toEqual([]);
    expect(handPips([id(6, 6), id(1, 2)])).toBe(15);
  });
});
