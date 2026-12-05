import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Chess } from 'chess.js';
import { db } from '../firebase';
import { CHESS_CLOCK_MS, chessClocks, hasCarton, hasQuine, lotoCard, morpionTurn, morpionWinner, nextDraw, type Cell } from '../lib/games';
import { LIVE_TURN_MS, applyLeave, applyMove as ludoApplyMove, applyRoll, bestToken, current as ludoCurrent, newLudo, readLudo, winnersOf, type LudoPace, type LudoState } from '../lib/ludo';
import {
  LIVE_MOVE_MS,
  applyMove as fanoApply,
  boardFromString,
  boardToString,
  endChain,
  legalMoves as fanoLegal,
  newFanorona,
  outcome,
  type FMove,
  type FanoronaState,
  type Side,
} from '../lib/fanorona';
import { LIVE_TURN_MS as DOM_TURN_MS, applyDrawOrPass, applyLeave as domLeave, applyPlay, autoMove, current as domCurrent, newDominoes, nextRound, readDominoes, type DomState } from '../lib/dominoes';
import type { Game, GameChatMessage, GameType } from './types';
import { ms, str, strArr } from './util';

export const GAME_INFO: Record<GameType, { label: string; players: string; min: number; max: number; color: string }> = {
  chess: { label: 'Chess', players: '2 players', min: 2, max: 2, color: '#34C3A0' },
  loto: { label: 'Loto', players: '2 to 30 players', min: 2, max: 30, color: '#F59E0B' },
  morpion: { label: 'Morpion', players: '2 players', min: 2, max: 2, color: '#F472B6' },
  ludo: { label: 'Ludo', players: '2 to 4 players · teams', min: 2, max: 4, color: '#D9443A' },
  fanorona: { label: 'Fanorona', players: "Madagascar's game · 2 players", min: 2, max: 2, color: '#7A5A2E' },
  dominoes: { label: 'Dominoes', players: '2 to 4 players · teams', min: 2, max: 4, color: '#0A5E4D' },
};

export interface DominoOptions {
  /** In 2 vs 2, the host's partner. */
  partner?: string | null;
  players: 2 | 3 | 4;
  teams: boolean;
  quick: boolean;
  pace: LudoPace;
  watchers: boolean;
}

export interface LudoOptions {
  tokensPer: 2 | 4;
  players: 2 | 3 | 4;
  teams: boolean;
  pace: LudoPace;
  watchers: boolean;
}

export interface FanoronaOptions {
  pace: LudoPace;
}

export const LOTO_INTERVAL_MS = 6000;

function toGame(id: string, x: Record<string, unknown>): Game {
  const type: GameType = x.type === 'loto' || x.type === 'morpion' || x.type === 'ludo' || x.type === 'fanorona' || x.type === 'dominoes' ? x.type : 'chess';
  return {
    id,
    type,
    title: str(x.title, GAME_INFO[type].label),
    status: x.status === 'playing' || x.status === 'finished' ? x.status : 'waiting',
    hostId: str(x.hostId),
    players: strArr(x.players),
    invited: strArr(x.invited),
    maxPlayers: Number(x.maxPlayers) || GAME_INFO[type].max,
    state: (x.state && typeof x.state === 'object' ? x.state : {}) as Record<string, unknown>,
    winners: strArr(x.winners),
    result: str(x.result),
    createdAt: ms(x.createdAt),
    updatedAt: ms(x.updatedAt),
  };
}

export function watchOpenGames(cb: (list: Game[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'games'), where('status', 'in', ['waiting', 'playing']), orderBy('updatedAt', 'desc'), limit(50)),
    (snap) => cb(snap.docs.map((d) => toGame(d.id, d.data({ serverTimestamps: 'estimate' })))),
    (e) => onError?.(e),
  );
}

export function watchRecentGames(cb: (list: Game[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'games'), where('status', '==', 'finished'), orderBy('updatedAt', 'desc'), limit(10)),
    (snap) => cb(snap.docs.map((d) => toGame(d.id, d.data({ serverTimestamps: 'estimate' })))),
    () => cb([]),
  );
}

export function watchGame(id: string, cb: (g: Game | null) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(
    doc(db, 'games', id),
    (snap) => cb(snap.exists() ? toGame(snap.id, snap.data({ serverTimestamps: 'estimate' })) : null),
    (e) => onError?.(e),
  );
}

function initialState(type: GameType, opts?: LudoOptions | FanoronaOptions | DominoOptions): Record<string, unknown> {
  if (type === 'dominoes') {
    const o = (opts as DominoOptions | undefined) ?? { players: 4, teams: true, quick: false, pace: 'live', watchers: true };
    return { setup: { teams: o.teams && o.players === 4, quick: o.quick, pace: o.pace, watchers: o.watchers, partner: o.partner ?? null } };
  }
  if (type === 'ludo') {
    const o = (opts as LudoOptions | undefined) ?? { tokensPer: 4, players: 4, teams: false, pace: 'live', watchers: true };
    return { setup: { tokensPer: o.tokensPer, teams: o.teams && o.players === 4, pace: o.pace, watchers: o.watchers } };
  }
  if (type === 'fanorona') return { setup: { pace: (opts as FanoronaOptions | undefined)?.pace ?? 'live' } };
  if (type === 'chess') {
    return { fen: new Chess().fen(), moves: [], white: null, black: null, whiteMs: CHESS_CLOCK_MS, blackMs: CHESS_CLOCK_MS, lastMoveAt: null, drawOffer: null, lastMove: null };
  }
  if (type === 'morpion') return { board: Array(9).fill(''), x: null, o: null, line: null };
  return { drawn: [], lastDrawAt: null, quine: null, carton: null };
}

export async function createGame(me: string, type: GameType, invited: string[], opts?: LudoOptions | FanoronaOptions | DominoOptions): Promise<string> {
  const maxPlayers = type === 'ludo' || type === 'dominoes' ? ((opts as LudoOptions | DominoOptions | undefined)?.players ?? 4) : GAME_INFO[type].max;
  const r = await addDoc(collection(db, 'games'), {
    type,
    title: GAME_INFO[type].label,
    status: 'waiting',
    hostId: me,
    players: [me],
    invited: invited.filter((u) => u !== me).slice(0, 30),
    maxPlayers,
    state: initialState(type, opts),
    winners: [],
    result: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return r.id;
}

export async function inviteToGame(id: string, uids: string[]): Promise<void> {
  if (uids.length === 0) return;
  await updateDoc(doc(db, 'games', id), { invited: arrayUnion(...uids), updatedAt: serverTimestamp() });
}

/** Joins a game; two-player games start as soon as the second player arrives. */
export async function joinGame(id: string, me: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('This game no longer exists');
    const g = toGame(snap.id, snap.data());
    if (g.players.includes(me)) return;
    if (g.status !== 'waiting') throw new Error('This game has already started');
    if (g.players.length >= g.maxPlayers) throw new Error('This game is full');
    const players = [...g.players, me];
    const update: Record<string, unknown> = { players, updatedAt: serverTimestamp() };
    if (g.type === 'ludo') {
      if (players.length === g.maxPlayers) {
        update.status = 'playing';
        update.state = ludoStart(g.state, players);
      }
    } else if (g.type === 'dominoes') {
      if (players.length === g.maxPlayers) {
        update.status = 'playing';
        update.state = domStart(g.state, players);
      }
    } else if (g.type === 'fanorona') {
      if (players.length === 2) {
        update.status = 'playing';
        update.state = fanoStart(g.state, players);
      }
    } else if (g.type !== 'loto' && players.length === 2) {
      const [first, second] = Math.random() < 0.5 ? players : [...players].reverse();
      update.status = 'playing';
      if (g.type === 'chess') update.state = { ...g.state, white: first, black: second, lastMoveAt: Date.now() };
      else update.state = { ...g.state, x: first, o: second };
    }
    tx.update(ref, update);
  });
}

export async function leaveGame(id: string, me: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const g = toGame(snap.id, snap.data());
    if (!g.players.includes(me)) return;
    if (g.status === 'waiting') {
      if (g.hostId === me) tx.update(ref, { status: 'finished', result: 'Cancelled by the host', updatedAt: serverTimestamp() });
      else tx.update(ref, { players: arrayRemove(me), updatedAt: serverTimestamp() });
      return;
    }
    if (g.status === 'playing' && g.type === 'dominoes') {
      const st = readDominoes(g.state);
      if (!st) return;
      tx.update(ref, domUpdate(g.state, domLeave(st, me, Date.now())));
      return;
    }
    if (g.status === 'playing' && g.type === 'ludo') {
      const st = readLudo(g.state);
      if (!st) return;
      const next = applyLeave(st, me, Date.now());
      tx.update(ref, ludoUpdate(g.state, next));
      return;
    }
    if (g.status === 'playing' && g.type !== 'loto') {
      const other = g.players.find((p) => p !== me);
      tx.update(ref, { status: 'finished', winners: other ? [other] : [], result: 'left', updatedAt: serverTimestamp() });
      return;
    }
    tx.update(ref, { players: arrayRemove(me), updatedAt: serverTimestamp() });
  });
}

export async function startLoto(id: string, me: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const g = toGame(snap.id, snap.data());
    if (g.hostId !== me) throw new Error('Only the host can start');
    if (g.players.length < 2) throw new Error('Wait for at least one more player');
    tx.update(ref, { status: 'playing', state: { ...g.state, lastDrawAt: Date.now() }, updatedAt: serverTimestamp() });
  });
}

/* Chess */

export async function chessMove(id: string, me: string, from: string, to: string, promotion = 'q'): Promise<boolean> {
  return runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const g = toGame(snap.id, snap.data());
    const s = g.state;
    if (g.status !== 'playing') return false;
    const chess = new Chess(String(s.fen));
    const turn = chess.turn();
    const mover = turn === 'w' ? s.white : s.black;
    if (mover !== me) return false;
    let move;
    try {
      move = chess.move({ from, to, promotion });
    } catch {
      return false;
    }
    const now = Date.now();
    const clocks = chessClocks(Number(s.whiteMs), Number(s.blackMs), turn, Number(s.lastMoveAt) || now, true, now);
    if ((turn === 'w' ? clocks.white : clocks.black) <= 0) return false;
    const next: Record<string, unknown> = {
      ...s,
      fen: chess.fen(),
      moves: [...((s.moves as string[]) ?? []), move.san],
      whiteMs: clocks.white,
      blackMs: clocks.black,
      lastMoveAt: now,
      drawOffer: null,
      lastMove: { from: move.from, to: move.to },
    };
    const update: Record<string, unknown> = { state: next, updatedAt: serverTimestamp() };
    if (chess.isCheckmate()) {
      update.status = 'finished';
      update.winners = [me];
      update.result = 'checkmate';
    } else if (chess.isDraw() || chess.isStalemate()) {
      update.status = 'finished';
      update.winners = [];
      update.result = chess.isStalemate() ? 'stalemate' : 'draw';
    }
    tx.update(ref, update);
    return true;
  });
}

export async function chessResign(id: string, me: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const g = toGame(snap.id, snap.data());
    if (g.status !== 'playing' || !g.players.includes(me)) return;
    const other = g.players.find((p) => p !== me);
    tx.update(ref, { status: 'finished', winners: other ? [other] : [], result: 'resigned', updatedAt: serverTimestamp() });
  });
}

export async function chessOfferDraw(id: string, me: string): Promise<void> {
  await updateDoc(doc(db, 'games', id), { 'state.drawOffer': me, updatedAt: serverTimestamp() });
}

export async function chessAnswerDraw(id: string, me: string, accept: boolean): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const g = toGame(snap.id, snap.data());
    const offer = g.state.drawOffer;
    if (!offer || offer === me || !g.players.includes(me)) return;
    if (accept) tx.update(ref, { status: 'finished', winners: [], result: 'draw', updatedAt: serverTimestamp() });
    else tx.update(ref, { 'state.drawOffer': null, updatedAt: serverTimestamp() });
  });
}

export async function chessClaimTimeout(id: string, me: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const g = toGame(snap.id, snap.data());
    const s = g.state;
    if (g.status !== 'playing' || !g.players.includes(me)) return;
    const turn = new Chess(String(s.fen)).turn();
    const clocks = chessClocks(Number(s.whiteMs), Number(s.blackMs), turn, Number(s.lastMoveAt) || Date.now(), true);
    const flagged = turn === 'w' ? clocks.white <= 0 : clocks.black <= 0;
    const loser = turn === 'w' ? s.white : s.black;
    if (!flagged || loser === me) return;
    tx.update(ref, { status: 'finished', winners: [me], result: 'time', updatedAt: serverTimestamp() });
  });
}

/* Morpion */

export async function morpionMove(id: string, me: string, cell: number): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const g = toGame(snap.id, snap.data());
    if (g.status !== 'playing') return;
    const board = ((g.state.board as Cell[]) ?? Array(9).fill('')).slice();
    const turn = morpionTurn(board);
    const mover = turn === 'X' ? g.state.x : g.state.o;
    if (mover !== me || board[cell]) return;
    board[cell] = turn;
    const w = morpionWinner(board);
    const update: Record<string, unknown> = { state: { ...g.state, board, line: w.line }, updatedAt: serverTimestamp() };
    if (w.winner) {
      update.status = 'finished';
      update.winners = w.winner === 'draw' ? [] : [me];
      update.result = w.winner === 'draw' ? 'draw' : 'line';
    }
    tx.update(ref, update);
  });
}

/* Loto */

/** Draws the next number. The host's phone draws on time; anyone can take over if the host goes quiet. */
export async function lotoDraw(id: string, me: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const g = toGame(snap.id, snap.data());
    if (g.status !== 'playing' || !g.players.includes(me)) return;
    const last = Number(g.state.lastDrawAt) || 0;
    const now = Date.now();
    const stale = now - last > LOTO_INTERVAL_MS * 2.5;
    if (me !== g.hostId && !stale) return;
    if (now - last < LOTO_INTERVAL_MS - 400) return;
    const drawn = (g.state.drawn as number[]) ?? [];
    const n = nextDraw(drawn);
    if (n == null) {
      tx.update(ref, { status: 'finished', result: 'All numbers drawn', updatedAt: serverTimestamp() });
      return;
    }
    tx.update(ref, { 'state.drawn': [...drawn, n], 'state.lastDrawAt': now, updatedAt: serverTimestamp() });
  });
}

export async function lotoClaim(id: string, me: string, kind: 'quine' | 'carton'): Promise<'won' | 'late' | 'invalid'> {
  return runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return 'invalid';
    const g = toGame(snap.id, snap.data());
    if (g.status !== 'playing' || !g.players.includes(me)) return 'invalid';
    const drawn = (g.state.drawn as number[]) ?? [];
    const card = lotoCard(id, me);
    if (kind === 'quine') {
      if (g.state.quine) return 'late';
      if (!hasQuine(card, drawn)) return 'invalid';
      tx.update(ref, { 'state.quine': me, updatedAt: serverTimestamp() });
      return 'won';
    }
    if (g.state.carton) return 'late';
    if (!hasCarton(card, drawn)) return 'invalid';
    const winners = Array.from(new Set([me, ...(g.state.quine ? [String(g.state.quine)] : [])]));
    tx.update(ref, { 'state.carton': me, status: 'finished', winners, result: 'carton', updatedAt: serverTimestamp() });
    return 'won';
  });
}

/* Room chat (players and watchers) */

export function watchGameChat(id: string, cb: (list: GameChatMessage[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'games', id, 'chat'), orderBy('createdAt', 'desc'), limit(80)),
    (snap) =>
      cb(
        snap.docs
          .map((d) => {
            const x = d.data({ serverTimestamps: 'estimate' });
            return { id: d.id, senderId: str(x.senderId), text: str(x.text), createdAt: ms(x.createdAt) };
          })
          .reverse(),
      ),
    () => cb([]),
  );
}

export async function sendGameChat(id: string, me: string, text: string): Promise<void> {
  const t = text.trim().slice(0, 500);
  if (!t) return;
  await addDoc(collection(db, 'games', id, 'chat'), { senderId: me, text: t, createdAt: serverTimestamp() });
}

/* Fun points */

export interface ScoreRow {
  uid: string;
  points: number;
  wins: number;
}

export function watchLeaderboard(month: string, cb: (list: ScoreRow[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'scores', month, 'players'), orderBy('points', 'desc'), limit(10)),
    (snap) => cb(snap.docs.map((d) => ({ uid: d.id, points: Number(d.data().points) || 0, wins: Number(d.data().wins) || 0 }))),
    () => cb([]),
  );
}


/* Ludo */

function ludoStart(state: Record<string, unknown>, players: string[]): Record<string, unknown> {
  const setup = (state.setup ?? {}) as Record<string, unknown>;
  const order = [...players];
  const st = newLudo(order, { tokensPer: setup.tokensPer === 2 ? 2 : 4, teams: setup.teams === true, pace: setup.pace === 'async' ? 'async' : 'live', watchers: setup.watchers !== false }, Date.now());
  return { setup, ...st };
}

function ludoUpdate(prev: Record<string, unknown>, next: LudoState): Record<string, unknown> {
  const update: Record<string, unknown> = { state: { setup: prev.setup ?? {}, ...next }, updatedAt: serverTimestamp() };
  if (next.ranking.length) {
    update.status = 'finished';
    update.winners = winnersOf(next);
    update.result = next.left.length && next.finished.length === 0 ? 'left' : 'home';
  }
  return update;
}

/** The host starts before every seat is taken (at least 2 players). */
export async function startLudo(id: string, me: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const g = toGame(snap.id, snap.data());
    if (g.hostId !== me) throw new Error('Only the host can start');
    if (g.status !== 'waiting') return;
    if (g.players.length < 2) throw new Error('Wait for at least one more player');
    const setup = (g.state.setup ?? {}) as Record<string, unknown>;
    if (setup.teams === true && g.players.length !== 4) throw new Error('Teams need 4 players');
    tx.update(ref, { status: 'playing', state: g.type === 'dominoes' ? domStart(g.state, g.players) : ludoStart(g.state, g.players), updatedAt: serverTimestamp() });
  });
}

async function ludoTx(id: string, fn: (s: LudoState, g: Game) => LudoState | null): Promise<LudoState | null> {
  return runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const g = toGame(snap.id, snap.data());
    if (g.status !== 'playing') return null;
    const s = readLudo(g.state);
    if (!s) return null;
    const next = fn(s, g);
    if (!next || next === s) return null;
    tx.update(ref, ludoUpdate(g.state, next));
    return next;
  });
}

export function ludoRoll(id: string, me: string): Promise<LudoState | null> {
  const value = 1 + Math.floor(Math.random() * 6);
  return ludoTx(id, (s) => applyRoll(s, me, value, Date.now()));
}

export function ludoMove(id: string, me: string, token: number): Promise<LudoState | null> {
  return ludoTx(id, (s) => ludoApplyMove(s, me, token, Date.now()));
}

/** In a live game, anyone in the room plays for a player whose time ran out. */
export function ludoAutoplay(id: string, me: string): Promise<LudoState | null> {
  return ludoTx(id, (s, g) => {
    if (!g.players.includes(me)) return null;
    if (s.pace !== 'live' || Date.now() - s.turnStartedAt < LIVE_TURN_MS + 1500) return null;
    const who = ludoCurrent(s);
    let next = s;
    if (next.dice == null) next = applyRoll(next, who, 1 + Math.floor(Math.random() * 6), Date.now());
    if (next.dice != null && ludoCurrent(next) === who) {
      const t = bestToken(next, who, next.dice);
      if (t != null) next = ludoApplyMove(next, who, t, Date.now());
    }
    return next;
  });
}

/* Fanorona: side a (first to play) is the second player to arrive, side b the host, chosen at random. */

function fanoStart(state: Record<string, unknown>, players: string[]): Record<string, unknown> {
  const [a, b] = Math.random() < 0.5 ? players : [...players].reverse();
  const f = newFanorona();
  return { setup: state.setup ?? {}, a, b, board: boardToString(f.board), turn: f.turn, chain: null, quiet: 0, lastMove: null, moves: 0, turnStartedAt: Date.now() };
}

export function readFano(state: Record<string, unknown>): (FanoronaState & { a: string; b: string; turnStartedAt: number; pace: LudoPace }) | null {
  if (typeof state.board !== 'string' || typeof state.a !== 'string' || typeof state.b !== 'string') return null;
  const setup = (state.setup ?? {}) as Record<string, unknown>;
  const chain = state.chain as FanoronaState['chain'];
  return {
    board: boardFromString(state.board),
    turn: state.turn === 'b' ? 'b' : 'a',
    chain: chain && typeof chain.piece === 'number' ? chain : null,
    quiet: Number(state.quiet) || 0,
    lastMove: (state.lastMove as FanoronaState['lastMove']) ?? null,
    moves: Number(state.moves) || 0,
    a: state.a,
    b: state.b,
    turnStartedAt: Number(state.turnStartedAt) || 0,
    pace: setup.pace === 'async' ? 'async' : 'live',
  };
}

function fanoUpdate(prev: Record<string, unknown>, s: FanoronaState, players: { a: string; b: string }, turnChanged: boolean): Record<string, unknown> {
  const state = {
    ...prev,
    board: boardToString(s.board),
    turn: s.turn,
    chain: s.chain,
    quiet: s.quiet,
    lastMove: s.lastMove,
    moves: s.moves,
    turnStartedAt: turnChanged ? Date.now() : prev.turnStartedAt ?? Date.now(),
  };
  const update: Record<string, unknown> = { state, updatedAt: serverTimestamp() };
  const out = outcome(s);
  if (out) {
    update.status = 'finished';
    update.winners = out === 'draw' ? [] : [out === 'a' ? players.a : players.b];
    update.result = out === 'draw' ? 'draw' : 'captured';
  }
  return update;
}

const sameMove = (m: FMove, x: { from: number; to: number; kind: FMove['kind'] }) => m.from === x.from && m.to === x.to && m.kind === x.kind;

export async function fanoMove(id: string, me: string, move: { from: number; to: number; kind: FMove['kind'] }): Promise<boolean> {
  return runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const g = toGame(snap.id, snap.data());
    const s = readFano(g.state);
    if (!s || g.status !== 'playing') return false;
    const side: Side | null = me === s.a ? 'a' : me === s.b ? 'b' : null;
    if (side !== s.turn) return false;
    const legal = fanoLegal(s).find((m) => sameMove(m, move));
    if (!legal) return false;
    const next = fanoApply(s, legal);
    tx.update(ref, fanoUpdate(g.state, next, s, next.turn !== s.turn));
    return true;
  });
}

export async function fanoEndChain(id: string, me: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const g = toGame(snap.id, snap.data());
    const s = readFano(g.state);
    if (!s || g.status !== 'playing' || !s.chain) return;
    if ((s.turn === 'a' ? s.a : s.b) !== me) return;
    tx.update(ref, fanoUpdate(g.state, endChain(s), s, true));
  });
}

/** Live games: if the other player has not moved for 3 minutes, you can claim the win. */
export async function fanoClaimTime(id: string, me: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const g = toGame(snap.id, snap.data());
    const s = readFano(g.state);
    if (!s || g.status !== 'playing' || s.pace !== 'live') return;
    const mover = s.turn === 'a' ? s.a : s.b;
    if (mover === me || !g.players.includes(me)) return;
    if (Date.now() - s.turnStartedAt < LIVE_MOVE_MS) return;
    tx.update(ref, { status: 'finished', winners: [me], result: 'time', updatedAt: serverTimestamp() });
  });
}

/** Same players, same settings, a fresh game. */
export async function rematch(g: Game, me: string): Promise<string> {
  const setup = (g.state.setup ?? {}) as Record<string, unknown>;
  const others = g.players.filter((u) => u !== me);
  if (g.type === 'ludo') {
    return createGame(me, 'ludo', others, {
      tokensPer: setup.tokensPer === 2 ? 2 : 4,
      players: Math.min(4, Math.max(2, g.players.length)) as 2 | 3 | 4,
      teams: setup.teams === true,
      pace: setup.pace === 'async' ? 'async' : 'live',
      watchers: setup.watchers !== false,
    });
  }
  if (g.type === 'fanorona') return createGame(me, 'fanorona', others, { pace: setup.pace === 'async' ? 'async' : 'live' });
  if (g.type === 'dominoes')
    return createGame(me, 'dominoes', others, {
      players: Math.min(4, Math.max(2, g.players.length)) as 2 | 3 | 4,
      teams: setup.teams === true,
      quick: setup.quick === true,
      pace: setup.pace === 'async' ? 'async' : 'live',
      watchers: setup.watchers !== false,
      partner: typeof setup.partner === 'string' ? (setup.partner === me ? g.hostId : setup.partner) : null,
    });
  return createGame(me, g.type, others);
}

export function watchMyGames(me: string, cb: (list: Game[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'games'), where('players', 'array-contains', me), where('status', 'in', ['waiting', 'playing']), orderBy('updatedAt', 'desc'), limit(20)),
    (snap) => cb(snap.docs.map((d) => toGame(d.id, d.data({ serverTimestamps: 'estimate' })))),
    () => cb([]),
  );
}

/* Dominoes */

function domStart(state: Record<string, unknown>, players: string[]): Record<string, unknown> {
  const setup = (state.setup ?? {}) as Record<string, unknown>;
  let order = [...players];
  // Partners sit opposite: seats 1 and 3 play together.
  const partner = typeof setup.partner === 'string' ? setup.partner : null;
  if (setup.teams === true && order.length === 4 && partner && order.includes(partner) && order[0] !== partner) {
    const rest = order.filter((u) => u !== order[0] && u !== partner);
    order = [order[0], rest[0], partner, rest[1]];
  }
  const st = newDominoes(order, { teams: setup.teams === true, pace: setup.pace === 'async' ? 'async' : 'live', quick: setup.quick === true, watchers: setup.watchers !== false }, Date.now());
  return { setup, ...st };
}

function domUpdate(prev: Record<string, unknown>, next: DomState): Record<string, unknown> {
  const update: Record<string, unknown> = { state: { setup: prev.setup ?? {}, ...next }, updatedAt: serverTimestamp() };
  if (next.over) {
    update.status = 'finished';
    update.winners = next.winners;
    update.result = next.left.length && next.winners.length && next.lastRound === null ? 'left' : 'points';
  }
  return update;
}

async function domTx(id: string, fn: (s: DomState, g: Game) => DomState | null): Promise<DomState | null> {
  return runTransaction(db, async (tx) => {
    const ref = doc(db, 'games', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const g = toGame(snap.id, snap.data());
    if (g.status !== 'playing') return null;
    const s = readDominoes(g.state);
    if (!s) return null;
    const next = fn(s, g);
    if (!next || next === s) return null;
    tx.update(ref, domUpdate(g.state, next));
    return next;
  });
}

export const domPlay = (id: string, me: string, tile: number, side: 'l' | 'r') => domTx(id, (s) => applyPlay(s, me, tile, side, Date.now()));
export const domDraw = (id: string, me: string) => domTx(id, (s) => applyDrawOrPass(s, me, Date.now()));

/** Anyone in the game deals the next round once the pause is over. */
export const domNextRound = (id: string, me: string) =>
  domTx(id, (s, g) => (g.players.includes(me) && s.between && Date.now() - s.turnStartedAt > 4000 ? nextRound(s, Date.now()) : null));

/** Live games: plays for a player whose time ran out. */
export const domAutoplay = (id: string, me: string) =>
  domTx(id, (s, g) => {
    if (!g.players.includes(me) || s.pace !== 'live' || s.between || s.over) return null;
    if (Date.now() - s.turnStartedAt < DOM_TURN_MS + 1500) return null;
    return autoMove(s, domCurrent(s), Date.now());
  });
