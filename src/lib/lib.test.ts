import { describe, expect, it } from 'vitest';
import { dmId, dmPeer, handleError, initials, isDmId, normalizeHandle, preferredNameError } from './ids';
import { directStatus, isUnread, seenByMembers, seenSummary } from './status';
import { duration, isoDate, monthGrid, shortTime } from './time';
import { activeMood, isPostType, moodStyle } from './catalog';
import { downsample, extForMime, pickVoiceMime } from './voice';
import { fitWithin, sniffBytes } from './media';

describe('ids', () => {
  it('builds the same direct chat id in both directions', () => {
    expect(dmId('b', 'a')).toBe('a_b');
    expect(dmId('a', 'b')).toBe('a_b');
    expect(() => dmId('a', 'a')).toThrow();
  });
  it('finds the peer of a direct chat', () => {
    expect(dmPeer('a_b', 'a')).toBe('b');
    expect(dmPeer('a_b', 'c')).toBeNull();
    expect(dmPeer('g_x', 'a')).toBeNull();
    expect(isDmId('a_b')).toBe(true);
    expect(isDmId('g_x')).toBe(false);
  });
  it('validates nicknames', () => {
    expect(normalizeHandle(' @Mike ')).toBe('mike');
    expect(handleError('mi')).toMatch(/At least/);
    expect(handleError('mike!')).toMatch(/Only/);
    expect(handleError('_mike')).toMatch(/start or end/);
    expect(handleError('mi..ke')).toMatch(/row/);
    expect(handleError('mike.r_92')).toBeNull();
  });
  it('validates preferred names and initials', () => {
    expect(preferredNameError('M')).not.toBeNull();
    expect(preferredNameError('Michael')).toBeNull();
    expect(initials('Michael')).toBe('MI');
    expect(initials('Fanja Rabe')).toBe('FR');
  });
});

describe('status', () => {
  it('computes direct message status', () => {
    expect(directStatus(null, true, 0, 0)).toBe('sending');
    expect(directStatus(100, false, 50, 40)).toBe('sent');
    expect(directStatus(100, false, 120, 40)).toBe('delivered');
    expect(directStatus(100, false, 120, 130)).toBe('seen');
    expect(directStatus(100, false, null, 130)).toBe('seen');
  });
  it('lists group readers', () => {
    expect(seenByMembers(100, 'me', { me: 200, a: 150, b: 90, c: null })).toEqual(['a']);
  });
  it('detects unread chats', () => {
    expect(isUnread(100, 'a', 50, 'me')).toBe(true);
    expect(isUnread(100, 'me', 50, 'me')).toBe(false);
    expect(isUnread(100, 'a', 150, 'me')).toBe(false);
    expect(isUnread(100, 'a', null, 'me')).toBe(true);
  });
  it('summarises seen by', () => {
    expect(seenSummary([], 0)).toBe('Not seen yet');
    expect(seenSummary(['Nirina'], 1)).toBe('Seen by Nirina');
    expect(seenSummary(['Nirina', 'Fanja'], 2)).toBe('Seen by Nirina and Fanja');
    expect(seenSummary(['Nirina', 'Fanja', 'Toky'], 24)).toBe('Seen by Nirina, Fanja, Toky and 21 others');
    expect(seenSummary(['Nirina', 'Fanja', 'Toky'], 4)).toBe('Seen by Nirina, Fanja, Toky and 1 other');
  });
});

describe('time', () => {
  it('formats durations and dates', () => {
    expect(duration(7)).toBe('0:07');
    expect(duration(75)).toBe('1:15');
    expect(isoDate(new Date(2026, 11, 3))).toBe('2026-12-03');
  });
  it('builds a Monday-first month grid', () => {
    const grid = monthGrid(2026, 11);
    expect(grid.length % 7).toBe(0);
    expect(grid[0]).toBeNull();
    expect(grid[1]?.getDate()).toBe(1);
    expect(grid.filter(Boolean).length).toBe(31);
  });
  it('formats short times', () => {
    const now = new Date(2026, 11, 3, 12, 0).getTime();
    expect(shortTime(now - 10_000, now)).toBe('now');
    expect(shortTime(now - 5 * 60_000, now)).toBe('5 min');
    expect(shortTime(now - 26 * 3600_000, now)).toBe('Yesterday');
  });
});

describe('catalog', () => {
  it('expires moods', () => {
    expect(activeMood({ key: 'busy', text: '', expiresAt: 10 }, 20)).toBeNull();
    expect(activeMood({ key: 'busy', text: '', expiresAt: 30 }, 20)?.key).toBe('busy');
    expect(moodStyle({ key: 'busy', text: '', expiresAt: 30 }).label).toBe('Busy');
    expect(moodStyle({ key: 'custom', text: 'Need coffee', expiresAt: 30 }).label).toBe('Need coffee');
  });
  it('checks post types', () => {
    expect(isPostType('urgent')).toBe(true);
    expect(isPostType('spam')).toBe(false);
  });
});

describe('media and voice', () => {
  it('fits images without upscaling', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
  it('prefers mp4 voice notes', () => {
    expect(pickVoiceMime((t) => t === 'audio/webm' || t === 'audio/mp4')).toBe('audio/mp4');
    expect(pickVoiceMime(() => false)).toBeNull();
    expect(extForMime('audio/webm;codecs=opus')).toBe('webm');
    expect(extForMime('audio/mp4')).toBe('m4a');
  });
  it('downsamples waveform peaks', () => {
    expect(downsample([], 4)).toHaveLength(4);
    expect(downsample([0.1, 0.9, 0.2, 0.4, 0.5, 0.6, 0.7, 0.8], 4)).toEqual([0.9, 0.4, 0.6, 0.8]);
  });
});

describe('photo format detection', () => {
  const bytes = (s: string, prefix: number[] = []) => new Uint8Array([...prefix, ...Array.from(s, (c) => c.charCodeAt(0))]);
  it('recognises HEIC by its header even without a type or extension', () => {
    expect(sniffBytes(bytes('ftypheic', [0, 0, 0, 24]))).toBe('heic');
    expect(sniffBytes(bytes('ftypmif1', [0, 0, 0, 24]))).toBe('heic');
  });
  it('recognises TIFF, GIF and SVG', () => {
    expect(sniffBytes(new Uint8Array([0x49, 0x49, 0x2a, 0]))).toBe('tiff');
    expect(sniffBytes(new Uint8Array([0x4d, 0x4d, 0, 0x2a]))).toBe('tiff');
    expect(sniffBytes(bytes('GIF89a'))).toBe('gif');
    expect(sniffBytes(bytes('<?xml version="1.0"?><svg xmlns="x">'))).toBe('svg');
  });
  it('falls back to the file name and type', () => {
    expect(sniffBytes(new Uint8Array([1, 2, 3]), 'IMG_0001.HEIC')).toBe('heic');
    expect(sniffBytes(new Uint8Array([1, 2, 3]), 'scan.dng')).toBe('tiff');
    expect(sniffBytes(new Uint8Array([0xff, 0xd8, 0xff]), 'photo.jpg', 'image/jpeg')).toBe('other');
  });
});

describe('search helpers', () => {
  it('ignores case and accents', async () => {
    const { matches, highlight } = await import('./search');
    expect(matches('Fête de Noël', 'fete noel')).toBe(true);
    expect(matches('Christmas party', 'christmas dinner')).toBe(false);
    expect(highlight('Secret Santa for Christmas', 'christmas').filter((p) => p.hit).map((p) => p.text)).toEqual(['Christmas']);
  });
});

import { clampClip, clipEnd, parseClock } from './clip';

describe('song part', () => {
  it('reads clock text', () => {
    expect(parseClock('1:02')).toBe(62);
    expect(parseClock('2:00')).toBe(120);
    expect(parseClock('75')).toBe(75);
    expect(parseClock('1.30')).toBe(90);
    expect(parseClock('1:75')).toBeNull();
    expect(parseClock('abc')).toBeNull();
  });
  it('keeps parts between 5 and 60 seconds', () => {
    expect(clampClip(62, 120, 200, 'end')).toEqual({ start: 62, end: 120 });
    expect(clampClip(10, 100, 200, 'end')).toEqual({ start: 40, end: 100 });
    expect(clampClip(10, 100, 200, 'start')).toEqual({ start: 10, end: 70 });
    expect(clampClip(50, 52, 200, 'end')).toEqual({ start: 50, end: 55 });
    expect(clampClip(190, 220, 200, 'both')).toEqual({ start: 170, end: 200 });
    expect(clampClip(0, 30, 20, 'both')).toEqual({ start: 0, end: 20 });
  });
  it('falls back to 30 seconds for old songs', () => {
    expect(clipEnd(12, undefined)).toBe(42);
    expect(clipEnd(12, 200)).toBe(72);
  });
});

import { cropFor } from './media';

describe('photo crop', () => {
  it('covers a 4:5 frame with a wide photo', () => {
    const c = cropFor(1.5, 0.8, 1, 0.5, 0.5);
    expect(c.h).toBeCloseTo(1);
    expect(c.w).toBeCloseTo(0.8 / 1.5);
    expect(c.x).toBeCloseTo((1 - 0.8 / 1.5) / 2);
  });
  it('zooms and stays inside the photo', () => {
    const c = cropFor(1, 1, 2, 0.95, 0.05);
    expect(c.w).toBeCloseTo(0.5);
    expect(c.x).toBeCloseTo(0.5);
    expect(c.y).toBeCloseTo(0);
  });
});

import { DEFAULT_CONFIG, DEFAULT_PRESETS, fillMonthPlan, scheduleOps } from './schedule';

describe('easy calendar', () => {
  it('replaces the schedule of chosen days and keeps personal events', () => {
    const existing = [
      { id: 'a', date: '2026-12-07', kind: 'shift' as const },
      { id: 'b', date: '2026-12-07', kind: 'personal' as const },
      { id: 'c', date: '2026-12-09', kind: 'off' as const },
    ];
    const ops = scheduleOps(['2026-12-07', '2026-12-08'], DEFAULT_PRESETS[3], existing);
    expect(ops.remove).toEqual(['a']);
    expect(ops.add.map((e) => [e.date, e.kind, e.start])).toEqual([
      ['2026-12-07', 'leave', ''],
      ['2026-12-08', 'leave', ''],
    ]);
    expect(scheduleOps(['2026-12-09'], null, existing)).toEqual({ remove: ['c'], add: [] });
  });
  it('fills the empty days of a month with the usual week', () => {
    // December 2026 starts on a Tuesday. From the 28th: Mon 28 to Thu 31.
    const plan = fillMonthPlan(2026, 11, DEFAULT_CONFIG, [{ id: 'x', date: '2026-12-29', kind: 'off' }], '2026-12-26');
    expect(plan.get('shift')).toEqual(['2026-12-28', '2026-12-30', '2026-12-31']);
    expect(plan.get('off')).toEqual(['2026-12-26', '2026-12-27']);
  });
});

import { copyWeekOps, weekDays, weekPlan, weekStart, workStatus } from './schedule';

describe('week calendar', () => {
  it('starts weeks on Sunday', () => {
    expect(weekDays(weekStart(new Date(2026, 11, 3)))).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(weekDays(weekStart(new Date(2026, 11, 6)))[0]).toBe('2026-12-06');
  });
  it('copies last week day by day and replaces the old schedule', () => {
    const ev = [
      { id: 'a', date: '2026-11-29', kind: 'off' as const, title: 'Day off', start: '', end: '' },
      { id: 'b', date: '2026-11-30', kind: 'shift' as const, title: 'Shift', start: '13:00', end: '22:00' },
      { id: 'c', date: '2026-12-07', kind: 'leave' as const, title: 'Leave', start: '', end: '' },
      { id: 'd', date: '2026-12-07', kind: 'personal' as const, title: 'Dentist', start: '', end: '' },
    ];
    const ops = copyWeekOps(ev, new Date(2026, 10, 29), new Date(2026, 11, 6));
    expect(ops.remove).toEqual(['c']);
    expect(ops.add.map((e) => [e.date, e.kind, e.start])).toEqual([
      ['2026-12-06', 'off', ''],
      ['2026-12-07', 'shift', '13:00'],
    ]);
  });
  it('builds a week from hours and days off', () => {
    const plan = weekPlan(new Date(2026, 11, 6), { start: '13:00', end: '22:00', label: 'Shift' }, [true, false, false, true, false, false, false]);
    expect(plan.filter((p) => p.kind === 'off').map((p) => p.date)).toEqual(['2026-12-06', '2026-12-09']);
    expect(plan.filter((p) => p.kind === 'shift')).toHaveLength(5);
  });
  it('says if someone is working now', () => {
    const s = { kind: 'shift' as const, start: '07:00', end: '16:00' };
    expect(workStatus(s, new Date(2026, 11, 3, 10, 0))).toBe('Working now · until 16:00');
    expect(workStatus(s, new Date(2026, 11, 3, 6, 0))).toBe('Starts at 07:00 today');
    expect(workStatus(s, new Date(2026, 11, 3, 17, 0))).toBe('Finished at 16:00 today');
    expect(workStatus({ kind: 'off', start: '', end: '' }, new Date())).toBe('Day off today');
  });
});

import { unreadCount } from './status';

describe('unread messages', () => {
  const base = { id: 'a_b', type: 'dm' as const, members: ['a', 'b'], admins: [], name: '', photoURL: null, createdBy: 'a', updatedAt: 100, delivered: {}, cleared: {} };
  it('uses the server count and at least 1', () => {
    expect(unreadCount({ ...base, lastMessage: { text: 'hi', senderId: 'b', kind: 'text', at: 100 }, reads: { a: 50 }, unread: { a: 3 } }, 'a')).toBe(3);
    expect(unreadCount({ ...base, lastMessage: { text: 'hi', senderId: 'b', kind: 'text', at: 100 }, reads: {}, unread: {} }, 'a')).toBe(1);
  });
  it('is 0 once read, for my own message, or after I deleted the chat', () => {
    expect(unreadCount({ ...base, lastMessage: { text: 'hi', senderId: 'b', kind: 'text', at: 100 }, reads: { a: 100 }, unread: { a: 2 } }, 'a')).toBe(0);
    expect(unreadCount({ ...base, lastMessage: { text: 'hi', senderId: 'a', kind: 'text', at: 100 }, reads: {}, unread: {} }, 'a')).toBe(0);
    expect(unreadCount({ ...base, cleared: { a: 200 }, lastMessage: { text: 'hi', senderId: 'b', kind: 'text', at: 100 }, reads: {}, unread: { a: 1 } }, 'a')).toBe(0);
  });
});
