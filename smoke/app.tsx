/* Full screens with seeded in-memory data: npx vite --config smoke/vite.smoke.ts, then open /smoke/app.html?p=/space */
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Suspense, lazy, useEffect, useState } from 'react';
import { AppStateContext, type AppState } from '../src/AppContext';
import { BottomNav } from '../src/components/BottomNav';
import { DialogProvider } from '../src/components/Dialog';
import { BadgeEarned } from '../src/components/Badges';
import { __seed, Timestamp } from './fakeFirestore';
import '../src/styles.css';
import type { Member } from '../src/data/types';
import { newLudo, type LudoState } from '../src/lib/ludo';
import { boardToString, newFanorona, applyMove, legalMoves } from '../src/lib/fanorona';
import { weekKey } from '../src/lib/games';
import { isoOf } from '../src/lib/money';
import { addDaysIso } from '../src/lib/space';
import { newDominoes, autoMove, current as domCurrent } from '../src/lib/dominoes';

const base: Member = { uid: 'me', preferredName: 'Rovaniaina Michael', nickname: 'mike', handleLower: 'mike', photoURL: null, bio: '', role: 'admin', title: 'sup', team: 'Night Owls', statusReason: '', status: 'active', mood: null, createdAt: 0 };
const mk = (uid: string, name: string, extra: Partial<Member> = {}): Member => ({ ...base, uid, preferredName: name, nickname: uid, handleLower: uid, role: 'member', title: 'agent', ...extra });
const people = [base, mk('fanja', 'Fanja'), mk('hery', 'Hery'), mk('toky', 'Toky'), mk('lova', 'Lova'), mk('nomena', 'Nomena'), mk('tiana', 'Tiana'), mk('rado', 'Rado')];
const byId = new Map(people.map((p) => [p.uid, p]));
const now = Date.now();
const today = isoOf(new Date());
const ts = (ms: number) => new Timestamp(ms);
const week = weekKey();
const lastWeek = addDaysIso(week, -7);

function seed() {
  // Schedule
  for (let i = 0; i < 8; i++) {
    const d = addDaysIso(today, i);
    __seed(`users/me/events/e${i}`, { title: 'Shift', date: d, start: '13:00', end: '22:00', kind: i === 3 ? 'off' : 'shift', visibility: 'everyone', createdAt: ts(now) });
  }
  // Tasks
  const tasks = [
    { title: 'Send the weekly report to Hery', due: addDaysIso(today, -1), list: 'Work', remind: 'at' },
    { title: 'Buy Fanja\'s birthday cake', due: today, time: '12:30', list: 'Personal', remind: '15' },
    { title: 'Check refund cases', due: today, beforeShift: true, list: 'Work', remind: 'at' },
    { title: 'Pay the internet bill', due: addDaysIso(today, 2), list: 'Personal', repeat: 'monthly', remind: 'none' },
    { title: 'Read the new process doc', due: null, list: 'Work', remind: 'none' },
    { title: 'Call mum', due: addDaysIso(today, -2), list: 'Personal', done: true, doneAt: ts(now - 3600e3) },
  ];
  tasks.forEach((t, i) => __seed(`users/me/tasks/t${i}`, { time: null, beforeShift: false, repeat: 'none', done: false, doneAt: null, noteId: null, createdAt: ts(now - i * 1000), ...t }));
  // Reminders
  __seed('reminders/r1', { uid: 'me', kind: 'task', text: 'Buy Fanja\'s birthday cake', body: 'Due at 12:30', at: now + 75 * 60e3, link: '/space?tab=todo', ref: 'task_t1', sent: false });
  __seed('reminders/r2', { uid: 'me', kind: 'shift', text: 'Your shift starts in 30 min', body: 'Shift 13:00 to 22:00', at: now + 4 * 3600e3, link: '/', ref: 'shift', sent: false });
  __seed('reminders/r3', { uid: 'me', kind: 'manual', text: 'Call the bank', body: '', at: now + 26 * 3600e3, link: '/space', ref: '', sent: false });
  // Notes
  __seed('notes/n1', { ownerId: 'me', title: 'Refund process', text: 'Check order, ask for a photo, then escalate to Tier 2 if over $50.', checklist: [], color: '#FDF3C7', photos: [], members: ['me'], shares: {}, groups: [], pinnedBy: ['me'], updatedAt: ts(now - 1e5), updatedBy: 'me' });
  __seed('notes/n2', { ownerId: 'me', title: 'Lunch order Friday', text: '', checklist: [{ id: 'a', text: 'Fanja: rice and chicken', done: true }, { id: 'b', text: 'Toky: soupe', done: false }, { id: 'c', text: 'Me: mine-sao', done: false }], color: '#D7EFE8', photos: [], members: ['me', 'fanja', 'toky'], shares: { fanja: 'edit', toky: 'view' }, groups: [{ id: 'g_team', name: 'Night Owls' }], pinnedBy: [], updatedAt: ts(now - 2e5), updatedBy: 'me' });
  __seed('notes/n3', { ownerId: 'hery', title: 'Handover 4 Dec', text: 'Customer 2281 will call back about the late parcel. Very long text to check wrapping in the card so we see the clamp working well on small phones and nothing overflows.', checklist: [], color: '#DCE8F5', photos: [], members: ['hery', 'me'], shares: { me: 'view' }, groups: [], pinnedBy: [], updatedAt: ts(now - 3e5), updatedBy: 'hery' });
  __seed('notes/n4', { ownerId: 'me', title: 'Ideas for Lily Market', text: 'Gift cards for Christmas, banner on the home page.', checklist: [], color: '#E8E1F7', photos: [], members: ['me'], shares: {}, groups: [], pinnedBy: [], updatedAt: ts(now - 4e5), updatedBy: 'me' });
  // Money
  const m = today.slice(0, 7);
  const tx = (id: string, type: string, amount: number, cat: string, name: string, date: string) => __seed(`users/me/txns/${id}`, { type, amount, cat, name, note: '', date, month: date.slice(0, 7), receipt: null, recurringId: null, createdAt: ts(now) });
  tx('x1', 'in', 620000, 'salary', 'Salary', `${m}-05`);
  tx('x2', 'out', 150000, 'rent', 'Rent', `${m}-01`);
  tx('x3', 'out', 12500, 'food', 'Lunch with the team', today);
  tx('x4', 'out', 45000, 'internet', 'Home internet', `${m}-02`);
  tx('x5', 'out', 22000, 'mobile', 'Airtime', `${m}-03`);
  tx('x6', 'out', 85500, 'food', 'Groceries', `${m}-04`);
  for (let k = 1; k <= 5; k++) {
    const d = new Date();
    d.setMonth(d.getMonth() - k);
    const mm = isoOf(d).slice(0, 7);
    tx(`p${k}a`, 'in', 600000, 'salary', 'Salary', `${mm}-05`);
    tx(`p${k}b`, 'out', 420000 + k * 23000, 'food', 'Spending', `${mm}-12`);
  }
  __seed('users/me/money/settings', { goals: { [String(new Date().getFullYear())]: 1500000 }, cats: [] });
  __seed('users/me/recurring/rc1', { name: 'Salary', amount: 620000, type: 'in', cat: 'salary', freq: 'monthly', day: 5, weekday: 0, month: 1, start: '2026-01-01', end: null, active: true, next: addDaysIso(today, 30), lastAdded: today, createdAt: ts(1) });
  __seed('users/me/recurring/rc2', { name: 'Rent', amount: 150000, type: 'out', cat: 'rent', freq: 'monthly', day: 1, weekday: 0, month: 1, start: '2026-01-01', end: null, active: true, next: addDaysIso(today, 20), lastAdded: null, createdAt: ts(2) });
  __seed('users/me/recurring/rc3', { name: 'Taxi-be pass', amount: 5000, type: 'out', cat: 'transport', freq: 'weekly', day: 1, weekday: 1, month: 1, start: '2026-01-01', end: null, active: false, next: null, lastAdded: null, createdAt: ts(3) });
  // Trips
  const members = ['me', 'fanja', 'hery', 'toky', 'lova', 'nomena', 'tiana', 'rado'];
  const payments: Record<string, unknown> = {};
  members.filter((u) => u !== 'lova').forEach((u, i) => (payments[u] = { status: u === 'rado' ? 'claimed' : 'paid', method: ['MVola', 'Cash', 'Orange Money'][i % 3], at: ts(now - i * 864e5) }));
  __seed('trips/tr1', { name: 'Ampefy weekend', start: addDaysIso(today, 7), end: addDaysIso(today, 8), organiserId: 'me', members, groupName: 'Night Owls', perPerson: 50000, methods: ['MVola', 'Orange Money', 'Cash'], payments, status: 'open', closedAt: null, createdAt: ts(now), spent: 248000 });
  __seed('trips/tr1/expenses/e1', { amount: 120000, label: 'Bus there and back', category: 'transport', paidBy: 'pot', date: addDaysIso(today, 7), receipt: null, authorId: 'me', createdAt: ts(now - 3e5) });
  __seed('trips/tr1/expenses/e2', { amount: 86000, label: 'Lunch at the lake', category: 'food', paidBy: 'pot', date: addDaysIso(today, 7), receipt: null, authorId: 'fanja', createdAt: ts(now - 2e5) });
  __seed('trips/tr1/expenses/e3', { amount: 42000, label: 'Snacks and water', category: 'food', paidBy: 'toky', date: addDaysIso(today, 7), receipt: null, authorId: 'toky', createdAt: ts(now - 1e5) });
  __seed('trips/tr2', { name: "Fanja's birthday", start: addDaysIso(today, 13), end: addDaysIso(today, 13), organiserId: 'hery', members: ['hery', 'me', 'toky', 'lova', 'nomena', 'tiana'], groupName: '', perPerson: 10000, methods: ['MVola', 'Cash'], payments: { hery: { status: 'paid', method: 'Cash', at: ts(now) } }, status: 'open', closedAt: null, createdAt: ts(now - 1e6), spent: 21000 });
  const closedPay: Record<string, unknown> = {};
  members.forEach((u) => (closedPay[u] = { status: 'paid', method: 'MVola', at: ts(now) }));
  __seed('trips/tr3', { name: 'Team night out', start: addDaysIso(today, -20), end: addDaysIso(today, -20), organiserId: 'me', members, groupName: '', perPerson: 50000, methods: ['MVola'], payments: closedPay, status: 'closed', closedAt: ts(now), createdAt: ts(now - 3e6), spent: 362000 });
  __seed('trips/tr3/expenses/a', { amount: 120000, label: 'Taxi', category: 'transport', paidBy: 'pot', date: addDaysIso(today, -20), receipt: null, authorId: 'me', createdAt: ts(1) });
  __seed('trips/tr3/expenses/b', { amount: 120000, label: 'Room', category: 'stay', paidBy: 'pot', date: addDaysIso(today, -20), receipt: null, authorId: 'me', createdAt: ts(2) });
  __seed('trips/tr3/expenses/c', { amount: 80000, label: 'Dinner', category: 'food', paidBy: 'pot', date: addDaysIso(today, -20), receipt: null, authorId: 'me', createdAt: ts(3) });
  __seed('trips/tr3/expenses/d', { amount: 42000, label: 'Snacks', category: 'food', paidBy: 'toky', date: addDaysIso(today, -20), receipt: null, authorId: 'toky', createdAt: ts(4) });
  // Games
  const order = ['toky', 'lova', 'fanja', 'me'];
  const st: LudoState = newLudo(order, { tokensPer: 4, teams: false, pace: 'live', watchers: true }, now);
  st.tokens = { toky: [-1, 10, 25, -1], lova: [-1, 3, 5, -1], fanja: [-1, 4, 30, -1], me: [-1, 11, 47, 56] };
  st.turn = 3;
  st.dice = 5;
  st.lastRoll = { uid: 'me', value: 5, at: now };
  __seed('games/g1', { type: 'ludo', title: 'Ludo', status: 'playing', hostId: 'me', players: order, invited: [], maxPlayers: 4, state: { setup: { tokensPer: 4, teams: false, pace: 'live', watchers: true }, ...st, turnStartedAt: now + 60e3 }, winners: [], result: '', createdAt: ts(now), updatedAt: ts(now) });
  const fin = { ...st, ranking: ['me', 'fanja', 'toky', 'lova'], finished: ['me'], moment: { by: 'me', victim: 'fanja', pos: 49 }, tokens: { ...st.tokens, me: [56, 56, 56, 56] } };
  __seed('games/g2', { type: 'ludo', title: 'Ludo', status: 'finished', hostId: 'me', players: order, invited: [], maxPlayers: 4, state: { setup: { tokensPer: 4 }, ...fin }, winners: ['me'], result: 'home', createdAt: ts(now), updatedAt: ts(now) });
  let f = newFanorona();
  for (let i = 0; i < 6; i++) {
    const mv = legalMoves(f).sort((a, b) => b.captured.length - a.captured.length)[0];
    if (!mv) break;
    f = applyMove(f, mv);
    if (f.chain) f = { ...f, chain: null, turn: f.turn === 'a' ? 'b' : 'a' };
  }
  __seed('games/g3', { type: 'fanorona', title: 'Fanorona', status: 'playing', hostId: 'hery', players: ['hery', 'me'], invited: [], maxPlayers: 2, state: { setup: { pace: 'live' }, a: 'me', b: 'hery', board: boardToString(f.board), turn: 'a', chain: null, quiet: 0, lastMove: f.lastMove, moves: f.moves, turnStartedAt: now - 60e3 }, winners: [], result: '', createdAt: ts(now), updatedAt: ts(now) });
  __seed('games/g4', { type: 'ludo', title: 'Ludo', status: 'waiting', hostId: 'fanja', players: ['fanja', 'toky'], invited: ['me'], maxPlayers: 4, state: { setup: { tokensPer: 2, teams: false, pace: 'async', watchers: true } }, winners: [], result: '', createdAt: ts(now), updatedAt: ts(now) });
  // Weekly
  [['fanja', 12, 4], ['me', 11, 3], ['toky', 7, 2], ['lova', 6, 2], ['nomena', 6, 2], ['hery', 4, 1], ['tiana', 3, 1]].forEach(([u, p, w]) => __seed(`weekly/${week}/players/${u}`, { ludo: p, ludoWins: w, fanorona: u === 'hery' ? 9 : 0, fanoronaWins: u === 'hery' ? 3 : 0 }));
  __seed('stats/fanja', { games: 41, wins: 24, played: { ludo: 30, chess: 11 }, champion: { ludo: 3, fanorona: 1 }, bestStreak: 5, streak: 2 });
  __seed('stats/me', { games: 12, wins: 6, played: { fanorona: 8, ludo: 4 }, champion: { fanorona: 2 }, bestStreak: 4, streak: 1 });
  // Dominoes: 4 players in teams, a few tiles already on the table, my turn.
  const dOrder = ['me', 'fanja', 'toky', 'hery'];
  let d = newDominoes(dOrder, { teams: true, pace: 'live', quick: false, watchers: true }, now);
  for (let i = 0; i < 7; i++) d = autoMove(d, domCurrent(d), now);
  for (let i = 0; i < 8 && domCurrent(d) !== 'me' && !d.between; i++) d = autoMove(d, domCurrent(d), now);
  d.turnStartedAt = now;
  d.scores = { A: 42, B: 35 };
  __seed('games/g5', { type: 'dominoes', title: 'Dominoes', status: 'playing', hostId: 'me', players: dOrder, invited: [], maxPlayers: 4, state: { setup: { teams: true, pace: 'live', quick: false, watchers: true, partner: 'toky' }, ...d }, winners: [], result: '', createdAt: ts(now), updatedAt: ts(now) });

  // Secret friend
  const Q = new URLSearchParams(location.search);
  const base0 = { invited: [], groupName: 'Night Owls', error: '', reveal: [], createdAt: ts(now) };
  __seed('secrets/s1', { ...base0, theme: 'santa', title: 'Night Owls Secret Santa', organiserId: 'fanja', members: ['fanja', 'toky', 'lova', 'hery'], mode: 'gift', budget: 10000, joinUntil: addDaysIso(today, 3), giftDay: addDaysIso(today, 12), status: 'open', createdAt: ts(now) });
  __seed('secrets/s2', { ...base0, theme: 'women', title: "Women's Day surprise", organiserId: 'me', members: ['me', 'fanja', 'hery', 'toky', 'lova', 'nomena'], mode: 'gift', budget: 20000, joinUntil: addDaysIso(today, -2), giftDay: addDaysIso(today, 4), status: 'drawn', createdAt: ts(now - 1e6) });
  __seed('secrets/s2/pairs/me', { to: 'fanja' });
  __seed('secrets/s2/wishes/fanja', { likes: ['Chocolate', 'Mugs', 'Plants', 'Lip balm', 'Books by Malagasy authors'], avoid: 'No perfume please, I am allergic' });
  __seed('secrets/s2/wishes/me', { likes: ['Coffee', 'Headphones'], avoid: '' });
  __seed('secrets/s2/threads/fanja/messages/m1', { from: 'santa', text: 'Hi Fanja! Quick question: tea or coffee? ☕', createdAt: ts(now - 4e5) });
  __seed('secrets/s2/threads/fanja/messages/m2', { from: 'friend', text: 'Tea all day! Who are you?? 👀', createdAt: ts(now - 3e5) });
  __seed('secrets/s2/threads/fanja/messages/m3', { from: 'santa', text: "Ha, nice try. You'll see on gift day.", createdAt: ts(now - 2e5) });
  __seed('secrets/s2/threads/me/messages/m1', { from: 'santa', text: 'Do you prefer something useful or something funny?', createdAt: ts(now - 5e5) });
  __seed('secrets/s3', { ...base0, theme: 'kindness', title: 'Kindness Week', organiserId: 'me', members: ['me', 'fanja', 'hery', 'toky', 'lova', 'nomena', 'tiana'], mode: 'kind', budget: 0, joinUntil: addDaysIso(today, -5), giftDay: today, status: 'drawn', createdAt: ts(now - 2e6) });
  __seed('secrets/s3/pairs/me', { to: 'tiana' });
  __seed('secrets/s3/guesses/fanja', { guess: 'me' });
  __seed('secrets/s3/guesses/hery', { guess: 'toky' });
  __seed('secrets/s3/guesses/lova', { guess: 'nomena' });
  const circle = ['me', 'hery', 'lova', 'fanja', 'toky', 'nomena', 'tiana', 'rado'];
  __seed('secrets/s4', { ...base0, theme: 'santa', title: 'Christmas Secret Santa', organiserId: 'hery', members: circle, mode: 'gift', budget: 10000, joinUntil: addDaysIso(today, -10), giftDay: addDaysIso(today, -1), status: 'revealed', reveal: circle.map((u, i) => ({ from: u, to: circle[(i + 1) % circle.length] })), createdAt: ts(now - 3e6) });
  __seed('secrets/s4/pairs/me', { to: 'hery' });
  __seed('secrets/s4/guesses/me', { guess: 'rado' });
  __seed('secrets/s4/guesses/fanja', { guess: 'lova' });

  // A post with reactions, and a group chat
  __seed('posts/p1', { authorId: 'fanja', type: 'general', text: 'Team lunch on Friday? 🍜', images: [{ url: '/smoke/media/test.jpg', path: 'p', width: 720, height: 1280 }], voice: null, music: null, musicLink: '', eventDate: '', createdAt: ts(now - 9e5), seenCount: 5, seenPreview: ['hery', 'toky'], reactionCounts: { haha: 2, love: 1, x1f973: 1 }, commentCount: 1 });
  __seed('posts/p1/reactions/hery', { kind: 'haha', at: ts(now - 5e5) });
  __seed('posts/p1/reactions/toky', { kind: 'haha', at: ts(now - 4e5) });
  __seed('posts/p1/reactions/lova', { kind: 'love', at: ts(now - 3e5) });
  __seed('posts/p1/reactions/nomena', { kind: 'x1f973', at: ts(now - 2e5) });
  __seed('posts/p1/comments/c1', { authorId: 'hery', text: 'Count me in!', createdAt: ts(now - 4e5), reactions: { toky: 'fire' } });
  __seed('conversations/g_team', { type: 'group', members: ['me', 'fanja', 'hery', 'toky', 'lova', 'nomena', 'tiana', 'rado'], admins: ['me'], name: 'Night Owls', photoURL: null, createdBy: 'me', lastMessage: null, updatedAt: ts(now), reads: {}, delivered: {}, cleared: {}, unread: {} });
  __seed('conversations/g_team/messages/m1', { senderId: 'hery', kind: 'text', text: 'Who is on break at 3?', createdAt: ts(now - 3e5), reactions: { toky: 'haha' } });
  __seed('conversations/g_team/messages/m2', { senderId: 'fanja', kind: 'text', text: 'Me! Bubble tea run 🧋', createdAt: ts(now - 2e5), reactions: {} });
  __seed('conversations/g_team/messages/m3', { senderId: 'toky', kind: 'text', text: 'Bring me one please 🙏', createdAt: ts(now - 1e5), reactions: {} });

  // Stories: a video from Fanja, a photo from Hery
  const vimg = { url: '/smoke/media/test.jpg', path: 'x', width: 720, height: 1280 };
  __seed('stories/st1', { authorId: 'fanja', image: vimg, video: { url: '/smoke/media/test.webm', path: 'v', start: 2, end: 12, width: 720, height: 1280, size: 3600000 }, caption: 'Happy birthday Toky!! 🎂', music: null, createdAt: ts(now - 7e5), expiresAt: now + 8e7, viewCount: 4 });
  __seed('stories/st2', { authorId: 'hery', image: vimg, video: null, caption: '', music: null, createdAt: ts(now - 6e5), expiresAt: now + 8e7, viewCount: 2 });

  // Memoo o'clock
  const pic = (a: string, b: string, t: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="600" height="800" fill="url(#g)"/><text x="300" y="420" font-size="64" text-anchor="middle" fill="white" font-family="sans-serif">${t}</text></svg>`)}`;
  const img = (u: string) => ({ url: u, path: 'x', width: 600, height: 800 });
  const mode = Q.get('clock') ?? 'live';
  const at = mode === 'late' ? now - 25 * 60e3 : mode === 'soon' ? now + 3600e3 : now - 40e3;
  __seed(`clock/${today}`, { at, sent: true });
  const shots: [string, string, string, string, boolean][] = [['fanja', '#F59E0B', '#B45309', 'Coffee break', false], ['hery', '#0E7C66', '#134E4A', 'Queue 12', false], ['toky', '#6366F1', '#312E81', 'Headset on', true], ['lova', '#EC4899', '#9D174D', 'Lunch', false], ['nomena', '#0EA5E9', '#075985', 'Sunset', false]];
  if (mode === 'posted') {
    __seed(`clock/${today}/shots/me`, { uid: 'me', back: img(pic('#F0743E', '#9A3412', 'My desk')), front: img(pic('#FDE68A', '#F59E0B', ':)')), at: ts(now - 20e3), late: false, reactions: { fanja: '😂' } });
    shots.forEach(([u, a, b, t, late], i) => __seed(`clock/${today}/shots/${u}`, { uid: u, back: img(pic(a, b, t)), front: i % 2 ? null : img(pic(b, a, ':D')), at: ts(now - 30e3 + i * 1000), late, reactions: i === 0 ? { me: '❤️', toky: '🔥', hery: '😂' } : {} }));
  }
  const days: Record<string, { url: string; late: boolean }> = {};
  for (let i = 1; i < 18; i++) if (i % 5 !== 0) days[addDaysIso(today, -i)] = { url: pic(['#F59E0B', '#0E7C66', '#6366F1', '#EC4899'][i % 4], '#111', String(i)), late: i % 7 === 0 };
  __seed('clockStats/me', { streak: 4, best: 9, total: Object.keys(days).length, onTime: Object.keys(days).length - 2, last: addDaysIso(today, -1), days });
}
seed();

const champions = { week: lastWeek, showWeek: week, winners: { ludo: { uid: 'fanja', points: 12, wins: 4 }, fanorona: { uid: 'me', points: 18, wins: 6 } }, congrats: ['hery', 'toky', 'lova'] };

const state: AppState = {
  user: { uid: 'me', email: 'me@example.com' } as AppState['user'],
  authReady: true,
  me: base,
  profileReady: true,
  members: people,
  memberById: (u) => byId.get(u),
  conversations: [{ id: 'g_team', type: 'group', members: people.map((p) => p.uid), admins: ['me'], name: 'Night Owls', photoURL: null, createdBy: 'me', lastMessage: null, updatedAt: now, reads: {}, delivered: {}, cleared: {}, unread: {} }],
  unreadChats: 0,
  unreadMessages: 0,
  notes: [],
  unreadNotes: 0,
  champions,
  toast: (t) => {
    console.log('toast', t);
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = t;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2500);
  },
  logout: async () => undefined,
};

const L = (f: () => Promise<Record<string, unknown>>, k: string) => lazy(() => f().then((m) => ({ default: m[k] as () => JSX.Element })));
const Feed = L(() => import('../src/screens/Feed'), 'Feed');
const Profile = L(() => import('../src/screens/Profile'), 'Profile');
const Games = L(() => import('../src/screens/Games'), 'Games');
const GameRoom = L(() => import('../src/screens/GameRoom'), 'GameRoom');
const Champions = L(() => import('../src/screens/Champions'), 'Champions');
const FanoronaLearn = L(() => import('../src/screens/FanoronaLocal'), 'FanoronaLearn');
const FanoronaPractice = L(() => import('../src/screens/FanoronaLocal'), 'FanoronaPractice');
const MySpace = L(() => import('../src/screens/MySpace'), 'MySpace');
const NoteEditor = L(() => import('../src/screens/NoteEditor'), 'NoteEditor');
const MoneyCharts = L(() => import('../src/screens/MoneyScreens'), 'MoneyCharts');
const MoneyCategories = L(() => import('../src/screens/MoneyScreens'), 'MoneyCategories');
const MoneyRecurring = L(() => import('../src/screens/MoneyScreens'), 'MoneyRecurring');
const MoneyGoal = L(() => import('../src/screens/MoneyScreens'), 'MoneyGoal');
const TripDetail = L(() => import('../src/screens/Trips'), 'TripDetail');
const TripPaid = L(() => import('../src/screens/Trips'), 'TripPaid');
const PostDetail = L(() => import('../src/screens/PostDetail'), 'PostDetail');
const ChatRoom = L(() => import('../src/screens/ChatRoom'), 'ChatRoom');
const StoryViewer = L(() => import('../src/screens/StoryViewer'), 'StoryViewer');
const SecretScreen = L(() => import('../src/screens/Secret'), 'SecretScreen');
const SecretChat = L(() => import('../src/screens/Secret'), 'SecretChat');
const ClockToday = L(() => import('../src/screens/Clock'), 'ClockToday');
const ClockCamera = L(() => import('../src/screens/Clock'), 'ClockCamera');
const ClockAlbum = L(() => import('../src/screens/Clock'), 'ClockAlbum');

const NAV = [/^\/$/, /^\/games$/, /^\/me$/, /^\/u\/[^/]+$/, /^\/space$/, /^\/games\/champions$/];
function Shell() {
  const loc = useLocation();
  const [, force] = useState(0);
  useEffect(() => {
    (window as unknown as { __path: string }).__path = loc.pathname + loc.search;
    force((x) => x + 1);
  }, [loc]);
  return (
    <div className="app">
      <Suspense fallback={<div>loading</div>}>
        <Routes>
          <Route path="/" element={<Feed />} />
          <Route path="/me" element={<Profile />} />
          <Route path="/u/:uid" element={<Profile />} />
          <Route path="/games" element={<Games />} />
          <Route path="/games/champions" element={<Champions />} />
          <Route path="/games/fanorona/learn" element={<FanoronaLearn />} />
          <Route path="/games/fanorona/practice" element={<FanoronaPractice />} />
          <Route path="/games/:id" element={<GameRoom />} />
          <Route path="/space" element={<MySpace />} />
          <Route path="/space/note/:id" element={<NoteEditor />} />
          <Route path="/space/charts" element={<MoneyCharts />} />
          <Route path="/space/categories" element={<MoneyCategories />} />
          <Route path="/space/recurring" element={<MoneyRecurring />} />
          <Route path="/space/goal" element={<MoneyGoal />} />
          <Route path="/trips/:id" element={<TripDetail />} />
          <Route path="/trips/:id/paid" element={<TripPaid />} />
          <Route path="/post/:id" element={<PostDetail />} />
          <Route path="/chats/:id" element={<ChatRoom />} />
          <Route path="/stories/:uid" element={<StoryViewer />} />
          <Route path="/secret/:id" element={<SecretScreen />} />
          <Route path="/secret/:id/chat/:mode" element={<SecretChat />} />
          <Route path="/clock" element={<ClockToday />} />
          <Route path="/clock/camera" element={<ClockCamera />} />
          <Route path="/clock/album/:uid" element={<ClockAlbum />} />
          <Route path="*" element={<div>no route</div>} />
        </Routes>
      </Suspense>
      {NAV.some((r) => r.test(loc.pathname)) && <BottomNav />}
      {new URLSearchParams(location.search).get('badge') === '1' && <BadgeEarned />}
    </div>
  );
}

const p = new URLSearchParams(location.search).get('p') ?? '/';
if (new URLSearchParams(location.search).get('badge') !== '1') localStorage.setItem('memoo.badgeSeen', JSON.stringify([`${lastWeek}:fanorona`]));
else localStorage.removeItem('memoo.badgeSeen');
createRoot(document.getElementById('root')!).render(
  <AppStateContext.Provider value={state}>
    <DialogProvider>
      <MemoryRouter initialEntries={[p]}>
        <Shell />
      </MemoryRouter>
    </DialogProvider>
  </AppStateContext.Provider>,
);
