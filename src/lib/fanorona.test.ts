import { describe, expect, it } from 'vitest';
import { applyMove, at, boardFromString, boardToString, botMove, count, endChain, initialBoard, legalMoves, newFanorona, outcome, strong, type Cell, type FanoronaState } from './fanorona';

function empty(): Cell[] {
  return Array(45).fill('');
}

function state(board: Cell[], turn: 'a' | 'b' = 'a'): FanoronaState {
  return { board, turn, chain: null, quiet: 0, lastMove: null, moves: 0 };
}

describe('fanorona', () => {
  it('starts with 22 pieces each and the centre empty', () => {
    const b = initialBoard();
    expect(count(b, 'a')).toBe(22);
    expect(count(b, 'b')).toBe(22);
    expect(b[at(4, 2)]).toBe('');
    expect(boardFromString(boardToString(b))).toEqual(b);
  });

  it('only allows capturing moves at the start, all into the centre', () => {
    const moves = legalMoves(newFanorona());
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.every((m) => m.kind && m.to === at(4, 2))).toBe(true);
  });

  it('knows which points have diagonals', () => {
    expect(strong(at(0, 0))).toBe(true);
    expect(strong(at(1, 0))).toBe(false);
    expect(strong(at(4, 2))).toBe(true);
  });

  it('captures a whole line by approach', () => {
    const b = empty();
    b[at(4, 3)] = 'a';
    b[at(4, 1)] = 'b';
    b[at(4, 0)] = 'b';
    b[at(0, 0)] = 'b';
    const m = legalMoves(state(b)).find((x) => x.to === at(4, 2) && x.kind === 'approach')!;
    expect(m.captured.sort()).toEqual([at(4, 0), at(4, 1)].sort());
    const next = applyMove(state(b), m);
    expect(count(next.board, 'b')).toBe(1);
  });

  it('captures by withdrawal', () => {
    const b = empty();
    b[at(3, 2)] = 'b';
    b[at(4, 2)] = 'a';
    b[at(8, 4)] = 'b';
    const m = legalMoves(state(b)).find((x) => x.to === at(5, 2) && x.kind === 'withdrawal')!;
    expect(m.captured).toEqual([at(3, 2)]);
  });

  it('chains captures with the same piece, never in the same direction twice', () => {
    const b = empty();
    b[at(0, 4)] = 'a';
    b[at(2, 4)] = 'b';
    b[at(1, 2)] = 'b';
    b[at(8, 0)] = 'b';
    let s = state(b);
    const first = legalMoves(s).find((m) => m.to === at(1, 4) && m.kind === 'approach')!;
    s = applyMove(s, first);
    expect(s.chain?.piece).toBe(at(1, 4));
    expect(s.turn).toBe('a');
    const next = legalMoves(s);
    expect(next.every((m) => m.from === at(1, 4) && m.kind)).toBe(true);
    expect(next.some((m) => m.dir.dx === 1 && m.dir.dy === 0)).toBe(false);
    s = endChain(s);
    expect(s.turn).toBe('b');
  });

  it('declares the winner when one side has no pieces left', () => {
    const b = empty();
    b[at(0, 0)] = 'a';
    expect(outcome(state(b, 'b'))).toBe('a');
  });

  it('the bot always picks a legal move and prefers the biggest capture', () => {
    const b = empty();
    b[at(4, 3)] = 'a';
    b[at(4, 1)] = 'b';
    b[at(4, 0)] = 'b';
    b[at(0, 3)] = 'a';
    b[at(8, 0)] = 'b';
    const m = botMove(state(b), 'normal', () => 0.5)!;
    expect(m.captured.length).toBe(2);
    const opening = botMove(newFanorona(), 'easy', () => 0.9)!;
    expect(legalMoves(newFanorona())).toContainEqual(opening);
  });
});
