import { describe, expect, it } from 'vitest';
import { chessClocks, clockText, hasCarton, hasQuine, lotoCard, lotoNumbers, monthKey, morpionTurn, morpionWinner, nextDraw, seededRandom, type Cell } from './games';
import { findMusicLink, parseMusicLink } from './links';

describe('loto', () => {
  it('builds the same card on every device', () => {
    expect(lotoCard('g1', 'u1')).toEqual(lotoCard('g1', 'u1'));
    expect(lotoCard('g1', 'u1')).not.toEqual(lotoCard('g1', 'u2'));
  });
  it('builds valid cards', () => {
    for (let i = 0; i < 50; i++) {
      const card = lotoCard('game', `user${i}`);
      expect(card).toHaveLength(3);
      card.forEach((row) => expect(row.filter((n) => n != null)).toHaveLength(5));
      const nums = lotoNumbers(card);
      expect(new Set(nums).size).toBe(15);
      for (let c = 0; c < 9; c++) {
        const col = card.map((r) => r[c]).filter((n): n is number => n != null);
        expect(col.length).toBeGreaterThan(0);
        const lo = c === 0 ? 1 : c * 10;
        const hi = c === 8 ? 90 : c * 10 + 9;
        col.forEach((n) => expect(n >= lo && n <= hi).toBe(true));
      }
    }
  });
  it('detects quine and carton', () => {
    const card = lotoCard('g', 'u');
    const row0 = card[0].filter((n): n is number => n != null);
    expect(hasQuine(card, row0)).toBe(true);
    expect(hasQuine(card, row0.slice(1))).toBe(false);
    expect(hasCarton(card, row0)).toBe(false);
    expect(hasCarton(card, lotoNumbers(card))).toBe(true);
  });
  it('draws numbers not drawn yet', () => {
    const drawn = Array.from({ length: 89 }, (_, i) => i + 1);
    expect(nextDraw(drawn)).toBe(90);
    expect(nextDraw([...drawn, 90])).toBeNull();
    const r = seededRandom('x');
    expect(r()).toBeGreaterThanOrEqual(0);
  });
});

describe('morpion', () => {
  it('finds winners and draws', () => {
    const b: Cell[] = ['X', 'X', 'X', 'O', 'O', '', '', '', ''];
    expect(morpionWinner(b)).toEqual({ winner: 'X', line: [0, 1, 2] });
    expect(morpionWinner(['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X']).winner).toBe('draw');
    expect(morpionWinner(Array(9).fill('') as Cell[]).winner).toBeNull();
    expect(morpionTurn(Array(9).fill('') as Cell[])).toBe('X');
    expect(morpionTurn(['X', '', '', '', '', '', '', '', ''])).toBe('O');
  });
});

describe('chess clock', () => {
  it('runs only the side to move', () => {
    const c = chessClocks(60000, 60000, 'w', 1000, true, 11000);
    expect(c).toEqual({ white: 50000, black: 60000 });
    expect(chessClocks(5000, 60000, 'w', 0, true, 10000).white).toBe(0);
    expect(clockText(61000)).toBe('1:01');
    expect(monthKey(new Date(2026, 11, 3))).toBe('2026-12');
  });
});

describe('music links', () => {
  it('parses Spotify and YouTube', () => {
    expect(parseMusicLink('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=x')?.embedUrl).toBe('https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC');
    expect(parseMusicLink('https://open.spotify.com/intl-fr/track/4uLU6hMCjMI75M1A2tKUQC')?.provider).toBe('spotify');
    expect(parseMusicLink('https://youtu.be/dQw4w9WgXcQ')?.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(parseMusicLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10')?.provider).toBe('youtube');
    expect(parseMusicLink('https://m.youtube.com/shorts/dQw4w9WgXcQ')?.provider).toBe('youtube');
    expect(parseMusicLink('https://example.com/x')).toBeNull();
    expect(parseMusicLink('javascript:alert(1)')).toBeNull();
    expect(findMusicLink('listen https://youtu.be/dQw4w9WgXcQ!')?.provider).toBe('youtube');
  });
});
