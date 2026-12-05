/* Money helpers for My balance and group trips. Amounts are whole Ariary. */

export type MoneyType = 'out' | 'in';
export type Freq = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface MoneyCat {
  id: string;
  name: string;
  type: MoneyType;
  color: string;
  icon: string;
  /** Monthly limit for spending categories (0 = none). */
  limit: number;
}

export const CAT_ICONS: Record<string, string> = {
  food: 'M7 3v8M5 3v4a2 2 0 004 0V3M7 11v10M17 3c-2 1-3 4-3 7h3v11',
  bus: 'M5 4h14v12H5zM5 11h14M7 19v2M17 19v2M8 14h.01M16 14h.01',
  phone: 'M8 3h8v18H8zM11 18h2',
  wifi: 'M2 9a15 15 0 0120 0M5 13a10 10 0 0114 0M9 17a4 4 0 016 0M12 20h.01',
  house: 'M3 11l9-7 9 7v9H3zM10 20v-5h4v5',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z',
  family: 'M8 11a3 3 0 100-6 3 3 0 000 6zM17 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM2 20c0-3 3-5 6-5s6 2 6 5M14 15c3 0 7 1.5 7 4.5',
  bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2',
  star: 'M12 4l2.4 5 5.6.6-4.2 3.8 1.2 5.5L12 16l-5 2.9 1.2-5.5L4 9.6l5.6-.6z',
  music: 'M9 18V5l12-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z',
  book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5M8 7h7',
  cash: 'M3 7h18v10H3zM12 15a3 3 0 100-6 3 3 0 000 6z',
  gift: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  bed: 'M3 18V8M3 14h18v4M21 14v-3a3 3 0 00-3-3h-7v6M7 11a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
};

export const CAT_COLORS = ['#C2410C', '#2F6FD6', '#6D4BD1', '#0E7C66', '#CA8A04', '#DB2777', '#0891B2', '#65A30D', '#8A8E99'];

export const DEFAULT_CATS: MoneyCat[] = [
  { id: 'food', name: 'Food', type: 'out', color: '#C2410C', icon: 'food', limit: 0 },
  { id: 'transport', name: 'Transport', type: 'out', color: '#2F6FD6', icon: 'bus', limit: 0 },
  { id: 'rent', name: 'Rent', type: 'out', color: '#CA8A04', icon: 'house', limit: 0 },
  { id: 'bills', name: 'Water and power', type: 'out', color: '#0891B2', icon: 'bolt', limit: 0 },
  { id: 'internet', name: 'Internet', type: 'out', color: '#0E7C66', icon: 'wifi', limit: 0 },
  { id: 'mobile', name: 'Mobile', type: 'out', color: '#6D4BD1', icon: 'phone', limit: 0 },
  { id: 'family', name: 'Family', type: 'out', color: '#DB2777', icon: 'family', limit: 0 },
  { id: 'health', name: 'Health', type: 'out', color: '#65A30D', icon: 'heart', limit: 0 },
  { id: 'shopping', name: 'Shopping', type: 'out', color: '#9333EA', icon: 'bag', limit: 0 },
  { id: 'fun', name: 'Going out', type: 'out', color: '#E11D48', icon: 'star', limit: 0 },
  { id: 'other', name: 'Other', type: 'out', color: '#8A8E99', icon: 'dots', limit: 0 },
  { id: 'salary', name: 'Salary', type: 'in', color: '#0E7C66', icon: 'cash', limit: 0 },
  { id: 'bonus', name: 'Bonus', type: 'in', color: '#CA8A04', icon: 'trend', limit: 0 },
  { id: 'side', name: 'Side job', type: 'in', color: '#2F6FD6', icon: 'briefcase', limit: 0 },
  { id: 'gift-in', name: 'Gift', type: 'in', color: '#DB2777', icon: 'gift', limit: 0 },
  { id: 'other-in', name: 'Other income', type: 'in', color: '#8A8E99', icon: 'dots', limit: 0 },
];
CAT_ICONS.briefcase = 'M4 8h16v11H4zM9 8V5h6v3M4 13h16';

export const MAX_AMOUNT = 10_000_000_000;

/** "12 500 Ar" with a non-breaking space between thousands. */
export function ar(n: number, sign: '' | '+' | '-' = ''): string {
  const v = Math.round(Math.abs(n));
  const s = String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${s} Ar`;
}

/** Same number without the currency, for big headings. */
export function num(n: number): string {
  return String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Keypad input: digits only, no leading zeros, capped. */
export function typeAmount(current: string, key: string): string {
  if (key === 'back') return current.slice(0, -1);
  const next = (current + key).replace(/^0+/, '');
  if (!/^\d*$/.test(next) || next.length > 10) return current;
  return next;
}

export function monthKeyOf(iso: string): string {
  return iso.slice(0, 7);
}

const pad = (n: number) => String(n).padStart(2, '0');
export const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseIso = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

export interface RecurringRule {
  freq: Freq;
  day: number;
  weekday: number;
  month: number;
  start: string;
  end: string | null;
}

function daysIn(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}

/** First date on or after `from` when the rule fires (null after its end). */
export function nextOccurrence(r: RecurringRule, from: string): string | null {
  const startIso = r.start > from ? r.start : from;
  const d = parseIso(startIso);
  for (let i = 0; i < 800; i++) {
    const y = d.getFullYear();
    const m = d.getMonth();
    let hit = false;
    if (r.freq === 'daily') hit = true;
    else if (r.freq === 'weekly') hit = d.getDay() === r.weekday;
    else if (r.freq === 'monthly') hit = d.getDate() === Math.min(r.day, daysIn(y, m));
    else hit = m === r.month - 1 && d.getDate() === Math.min(r.day, daysIn(y, m));
    if (hit) {
      const iso = isoOf(d);
      return r.end && iso > r.end ? null : iso;
    }
    d.setDate(d.getDate() + 1);
  }
  return null;
}

/** Day after an ISO date. */
export function nextDay(iso: string): string {
  const d = parseIso(iso);
  d.setDate(d.getDate() + 1);
  return isoOf(d);
}

export function freqText(r: RecurringRule): string {
  const ord = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
  const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MO = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  if (r.freq === 'daily') return 'Every day';
  if (r.freq === 'weekly') return `Weekly, on ${WD[r.weekday] ?? 'Monday'}`;
  if (r.freq === 'monthly') return `Monthly, on the ${ord(r.day)}`;
  return `Yearly, on ${r.day} ${MO[r.month - 1] ?? 'January'}`;
}

/** Monthly value of a rule, for the "every month in / out" summary. */
export function monthlyValue(amount: number, freq: Freq): number {
  if (freq === 'daily') return amount * 30;
  if (freq === 'weekly') return Math.round((amount * 52) / 12);
  if (freq === 'yearly') return Math.round(amount / 12);
  return amount;
}

export type BudgetState = 'none' | 'ok' | 'near' | 'over' | 'full';

export function budgetState(spent: number, limit: number): BudgetState {
  if (!limit) return 'none';
  if (spent === limit) return 'full';
  if (spent > limit) return 'over';
  return spent >= limit * 0.85 ? 'near' : 'ok';
}

/** What is still needed per remaining month (including this one) to reach a yearly goal. */
export function goalPlan(goal: number, saved: number, today: Date): { left: number; perMonth: number; monthsLeft: number; daysLeft: number; pct: number } {
  const left = Math.max(0, goal - saved);
  const monthsLeft = 12 - today.getMonth();
  const end = new Date(today.getFullYear(), 11, 31);
  const daysLeft = Math.max(0, Math.round((end.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86_400_000));
  return { left, perMonth: Math.ceil(left / Math.max(1, monthsLeft)), monthsLeft, daysLeft, pct: goal > 0 ? Math.min(100, Math.round((saved / goal) * 100)) : 0 };
}

/* Group trips */

export interface TripExpenseLite {
  amount: number;
  paidBy: string;
  category: string;
}

export interface TripLite {
  members: string[];
  perPerson: number;
  payments: Record<string, { status: 'claimed' | 'paid'; method: string; at: number | null }>;
}

export interface TripTotals {
  budget: number;
  collected: number;
  paidCount: number;
  spent: number;
  spentPot: number;
  owed: Record<string, number>;
  left: number;
}

export function tripTotals(t: TripLite, expenses: TripExpenseLite[]): TripTotals {
  const paid = t.members.filter((u) => t.payments[u]?.status === 'paid');
  const collected = paid.length * t.perPerson;
  let spent = 0;
  let spentPot = 0;
  const owed: Record<string, number> = {};
  for (const e of expenses) {
    spent += e.amount;
    if (e.paidBy === 'pot') spentPot += e.amount;
    else owed[e.paidBy] = (owed[e.paidBy] ?? 0) + e.amount;
  }
  return { budget: t.members.length * t.perPerson, collected, paidCount: paid.length, spent, spentPot, owed, left: collected - spent };
}

/** Final balance per person: positive gets money back, negative still owes. Rounded so it adds up. */
export function settle(t: TripLite, expenses: TripExpenseLite[]): Record<string, number> {
  const n = t.members.length;
  if (n === 0) return {};
  const tot = tripTotals(t, expenses);
  const share = tot.spent / n;
  const out: Record<string, number> = {};
  for (const u of t.members) {
    const put = (t.payments[u]?.status === 'paid' ? t.perPerson : 0) + (tot.owed[u] ?? 0);
    out[u] = Math.floor(put - share);
  }
  return out;
}
