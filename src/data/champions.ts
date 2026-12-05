import { collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { str, strArr } from './util';

export type ChampGame = 'ludo' | 'fanorona' | 'dominoes' | 'chess';
export const CHAMP_GAMES: ChampGame[] = ['ludo', 'fanorona', 'dominoes', 'chess'];
export const CHAMP_TITLE: Record<ChampGame, { game: string; title: string }> = {
  ludo: { game: 'Ludo', title: 'Ludo champion' },
  fanorona: { game: 'Fanorona', title: 'Fanorona master' },
  dominoes: { game: 'Dominoes', title: 'Domino master' },
  chess: { game: 'Chess', title: 'Chess champion' },
};

export interface Champions {
  /** The week that was won ("2026-11-29"); badges show during the following week. */
  week: string;
  /** The week the badges are shown in. */
  showWeek: string;
  winners: Partial<Record<ChampGame, { uid: string; points: number; wins: number }>>;
  congrats: string[];
}

export const NO_CHAMPIONS: Champions = { week: '', showWeek: '', winners: {}, congrats: [] };

export function watchChampions(cb: (c: Champions) => void): () => void {
  return onSnapshot(
    doc(db, 'champions', 'current'),
    (snap) => {
      const x = snap.data();
      if (!x) return cb(NO_CHAMPIONS);
      const winners: Champions['winners'] = {};
      const w = (x.winners ?? {}) as Record<string, Record<string, unknown>>;
      for (const g of CHAMP_GAMES) if (w[g] && typeof w[g].uid === 'string') winners[g] = { uid: String(w[g].uid), points: Number(w[g].points) || 0, wins: Number(w[g].wins) || 0 };
      const congrats = x.congrats && typeof x.congrats === 'object' ? Object.keys(x.congrats as object) : strArr(x.congrats);
      cb({ week: str(x.week), showWeek: str(x.showWeek), winners, congrats });
    },
    () => cb(NO_CHAMPIONS),
  );
}

export async function congratulate(me: string): Promise<void> {
  await updateDoc(doc(db, 'champions', 'current'), { [`congrats.${me}`]: true });
}

/** Badges of one person this week. */
export function badgesOf(c: Champions, uid: string): ChampGame[] {
  return CHAMP_GAMES.filter((g) => c.winners[g]?.uid === uid);
}

export interface WeekRow {
  uid: string;
  points: number;
  wins: number;
}

export function watchWeek(week: string, game: ChampGame, cb: (list: WeekRow[]) => void): () => void {
  return onSnapshot(
    query(collection(db, 'weekly', week, 'players'), where(game, '>', 0), orderBy(game, 'desc'), limit(30)),
    (snap) =>
      cb(
        snap.docs
          .map((d) => ({ uid: d.id, points: Number(d.get(game)) || 0, wins: Number(d.get(`${game}Wins`)) || 0 }))
          .sort((a, b) => b.points - a.points || b.wins - a.wins),
      ),
    () => cb([]),
  );
}

export interface PlayerStats {
  games: number;
  wins: number;
  played: Record<string, number>;
  champion: Partial<Record<ChampGame, number>>;
  bestStreak: number;
  streak: number;
}

export const NO_STATS: PlayerStats = { games: 0, wins: 0, played: {}, champion: {}, bestStreak: 0, streak: 0 };

export function watchStats(uid: string, cb: (s: PlayerStats) => void): () => void {
  return onSnapshot(
    doc(db, 'stats', uid),
    (snap) => {
      const x = snap.data();
      if (!x) return cb(NO_STATS);
      const nums = (v: unknown) => {
        const out: Record<string, number> = {};
        if (v && typeof v === 'object') for (const [k, n] of Object.entries(v as Record<string, unknown>)) out[k] = Number(n) || 0;
        return out;
      };
      cb({ games: Number(x.games) || 0, wins: Number(x.wins) || 0, played: nums(x.played), champion: nums(x.champion), bestStreak: Number(x.bestStreak) || 0, streak: Number(x.streak) || 0 });
    },
    () => cb(NO_STATS),
  );
}

/* Who is watching a game: a small heartbeat doc per watcher. */

export function watchWatchers(gameId: string, cb: (n: number) => void): () => void {
  return onSnapshot(
    collection(db, 'games', gameId, 'watchers'),
    (snap) => {
      const fresh = Date.now() - 3 * 60_000;
      cb(snap.docs.filter((d) => (d.get('at')?.toMillis?.() ?? 0) > fresh).length);
    },
    () => cb(0),
  );
}

export function startWatching(gameId: string, me: string): () => void {
  const ref = doc(db, 'games', gameId, 'watchers', me);
  const beat = () => setDoc(ref, { at: serverTimestamp() }).catch(() => undefined);
  void beat();
  const t = window.setInterval(beat, 90_000);
  return () => {
    window.clearInterval(t);
    deleteDoc(ref).catch(() => undefined);
  };
}
