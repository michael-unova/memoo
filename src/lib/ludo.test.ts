import { describe, expect, it } from 'vitest';
import { HOME, HOME_COLUMN, SAFE, START, TRACK, YARD, absIndex, applyLeave, applyMove, applyRoll, bestToken, capturesAt, current, hintFor, legalMoves, ludoPoints, newLudo, readLudo, tokenSpot, winnersOf, type LudoState } from './ludo';

const opts = { tokensPer: 4 as const, teams: false, pace: 'live' as const, watchers: true };

function withTokens(s: LudoState, t: Record<string, number[]>): LudoState {
  return { ...s, tokens: { ...s.tokens, ...t } };
}

describe('ludo board', () => {
  it('has a 52-cell loop of distinct cells with starts in the right places', () => {
    expect(TRACK).toHaveLength(52);
    expect(new Set(TRACK.map(([r, c]) => `${r},${c}`)).size).toBe(52);
    expect(TRACK[START.red]).toEqual([6, 1]);
    expect(TRACK[START.green]).toEqual([1, 8]);
    expect(TRACK[START.yellow]).toEqual([8, 13]);
    expect(TRACK[START.blue]).toEqual([13, 6]);
    expect(TRACK[8]).toEqual([2, 6]);
    expect(TRACK[47]).toEqual([8, 2]);
  });

  it('neighbouring track cells touch each other', () => {
    for (let i = 0; i < 52; i++) {
      const [r1, c1] = TRACK[i];
      const [r2, c2] = TRACK[(i + 1) % 52];
      expect(Math.abs(r1 - r2) + Math.abs(c1 - c2) <= 2).toBe(true);
    }
  });

  it('enters the home column right after the last track cell', () => {
    for (const color of ['red', 'green', 'yellow', 'blue'] as const) {
      const [r, c] = TRACK[absIndex(color, 50)];
      const [hr, hc] = HOME_COLUMN[color][0];
      expect(Math.abs(r - hr) + Math.abs(c - hc)).toBe(1);
    }
    expect(tokenSpot('red', 51, 0)).toEqual({ x: 1.5, y: 7.5 });
  });
});

describe('ludo rules', () => {
  it('needs a 6 to leave the yard and passes the turn otherwise', () => {
    const s = newLudo(['a', 'b'], opts, 0);
    const r = applyRoll(s, 'a', 3, 1);
    expect(r.dice).toBeNull();
    expect(current(r)).toBe('b');
    expect(r.note).toBe('no-move');
    const six = applyRoll(s, 'a', 6, 1);
    expect(six.dice).toBe(6);
    expect(legalMoves(six, 'a', 6)).toEqual([0, 1, 2, 3]);
    const moved = applyMove(six, 'a', 0, 2);
    expect(moved.tokens.a[0]).toBe(0);
    expect(current(moved)).toBe('a');
  });

  it('only the current player can roll', () => {
    const s = newLudo(['a', 'b'], opts, 0);
    expect(applyRoll(s, 'b', 6, 1)).toBe(s);
  });

  it('captures on a normal cell, gives another turn, and records the moment', () => {
    // a is red, b is yellow. Yellow at its pos 30 sits on absolute cell (26 + 30) % 52 = 4 = red pos 4.
    let s = withTokens(newLudo(['a', 'b'], opts, 0), { a: [1, YARD, YARD, YARD], b: [30, YARD, YARD, YARD] });
    expect(capturesAt(s, 'a', 4)).toEqual([{ uid: 'b', token: 0, pos: 30 }]);
    s = applyRoll(s, 'a', 3, 1);
    expect(hintFor(s, 'a', 0, 3)).toBe('capture');
    s = applyMove(s, 'a', 0, 2);
    expect(s.tokens.b[0]).toBe(YARD);
    expect(s.moment).toEqual({ by: 'a', victim: 'b', pos: 30 });
    expect(current(s)).toBe('a');
  });

  it('never captures on a safe cell', () => {
    const s = withTokens(newLudo(['a', 'b'], opts, 0), { a: [5, YARD, YARD, YARD], b: [34, YARD, YARD, YARD] });
    expect(SAFE.has(absIndex('red', 8))).toBe(true);
    expect(capturesAt(s, 'a', 8)).toEqual([]);
  });

  it('needs the exact number to finish', () => {
    const s = withTokens(newLudo(['a', 'b'], opts, 0), { a: [54, HOME, HOME, HOME] });
    expect(legalMoves(s, 'a', 3)).toEqual([]);
    expect(legalMoves(s, 'a', 2)).toEqual([0]);
  });

  it('ends a two-player game when the first player brings every token home', () => {
    let s = withTokens(newLudo(['a', 'b'], opts, 0), { a: [54, HOME, HOME, HOME] });
    s = applyRoll(s, 'a', 2, 1);
    s = applyMove(s, 'a', 0, 2);
    expect(s.ranking).toEqual(['a', 'b']);
    expect(winnersOf(s)).toEqual(['a']);
    expect(ludoPoints(s)).toEqual({ a: 3 });
  });

  it('keeps playing for 2nd place with 3 players and gives 1 point to 2nd', () => {
    let s = withTokens(newLudo(['a', 'b', 'c'], opts, 0), { a: [54, HOME, HOME, HOME] });
    s = applyMove(applyRoll(s, 'a', 2, 1), 'a', 0, 2);
    expect(s.ranking).toEqual([]);
    expect(s.finished).toEqual(['a']);
    expect(current(s)).toBe('b');
    s = withTokens(s, { b: [55, HOME, HOME, HOME] });
    s = applyMove(applyRoll(s, 'b', 1, 3), 'b', 0, 4);
    expect(s.ranking).toEqual(['a', 'b', 'c']);
    expect(ludoPoints(s)).toEqual({ a: 3, b: 1 });
  });

  it('three sixes in a row lose the turn', () => {
    let s = withTokens(newLudo(['a', 'b'], opts, 0), { a: [10, YARD, YARD, YARD] });
    s = applyMove(applyRoll(s, 'a', 6, 1), 'a', 0, 1);
    s = applyMove(applyRoll(s, 'a', 6, 2), 'a', 0, 2);
    s = applyRoll(s, 'a', 6, 3);
    expect(s.note).toBe('three-sixes');
    expect(current(s)).toBe('b');
  });

  it('partners never capture each other and win together', () => {
    const t = { ...opts, teams: true };
    let s = newLudo(['a', 'b', 'c', 'd'], t, 0);
    // a is red, c is yellow: partners.
    s = withTokens(s, { a: [1, YARD, YARD, YARD], c: [30, YARD, YARD, YARD] });
    expect(capturesAt(s, 'a', 4)).toEqual([]);
    s = withTokens(s, { a: [HOME, HOME, HOME, HOME], c: [55, HOME, HOME, HOME] });
    s = { ...s, finished: ['a'], turn: 2 };
    s = applyMove(applyRoll(s, 'c', 1, 1), 'c', 0, 2);
    expect(winnersOf(s).sort()).toEqual(['a', 'c']);
    expect(ludoPoints(s)).toEqual({ a: 3, c: 3 });
  });

  it('when a player leaves a two-player game the other wins', () => {
    const s = applyLeave(newLudo(['a', 'b'], opts, 0), 'a', 5);
    expect(s.ranking[0]).toBe('b');
  });

  it('autopilot prefers a capture', () => {
    let s = withTokens(newLudo(['a', 'b'], opts, 0), { a: [1, 20, YARD, YARD], b: [30, YARD, YARD, YARD] });
    s = applyRoll(s, 'a', 3, 1);
    expect(bestToken(s, 'a', 3)).toBe(0);
  });

  it('reads partial stored data safely', () => {
    expect(readLudo({ order: ['x'] })).toBeNull();
    const r = readLudo({ order: ['x', 'y'], tokensPer: 2, tokens: { x: [3] } })!;
    expect(r.tokens.x).toEqual([3, YARD]);
    expect(r.tokens.y).toEqual([YARD, YARD]);
  });
});
