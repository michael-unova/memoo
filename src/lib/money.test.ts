import { describe, expect, it } from 'vitest';
import { ar, budgetState, goalPlan, monthlyValue, nextOccurrence, settle, tripTotals, typeAmount } from './money';
import { groupTasks, nextDue, taskRingAt, untilText, type TaskLite } from './space';

describe('money', () => {
  it('formats Ariary with grouped thousands', () => {
    expect(ar(1250000)).toBe('1 250 000 Ar');
    expect(ar(12500, '-')).toBe('-12 500 Ar');
    expect(ar(0)).toBe('0 Ar');
  });

  it('types amounts on the keypad', () => {
    expect(typeAmount('', '0')).toBe('');
    expect(typeAmount('12', '000')).toBe('12000');
    expect(typeAmount('12000', 'back')).toBe('1200');
    expect(typeAmount('9999999999', '9')).toBe('9999999999');
  });

  it('finds the next date of recurring rules', () => {
    const monthly = { freq: 'monthly' as const, day: 31, weekday: 0, month: 1, start: '2026-01-01', end: null };
    expect(nextOccurrence(monthly, '2026-02-01')).toBe('2026-02-28');
    expect(nextOccurrence({ ...monthly, day: 5 }, '2026-12-05')).toBe('2026-12-05');
    expect(nextOccurrence({ ...monthly, day: 5 }, '2026-12-06')).toBe('2027-01-05');
    const weekly = { freq: 'weekly' as const, day: 1, weekday: 1, month: 1, start: '2026-12-01', end: null };
    expect(nextOccurrence(weekly, '2026-12-05')).toBe('2026-12-07');
    expect(nextOccurrence({ ...weekly, end: '2026-12-06' }, '2026-12-05')).toBeNull();
    expect(monthlyValue(5000, 'weekly')).toBe(21667);
  });

  it('reads budget states', () => {
    expect(budgetState(10, 0)).toBe('none');
    expect(budgetState(50, 100)).toBe('ok');
    expect(budgetState(90, 100)).toBe('near');
    expect(budgetState(100, 100)).toBe('full');
    expect(budgetState(102, 100)).toBe('over');
  });

  it('plans the yearly goal', () => {
    const p = goalPlan(1500000, 1170000, new Date(2026, 11, 5));
    expect(p.left).toBe(330000);
    expect(p.pct).toBe(78);
    expect(p.monthsLeft).toBe(1);
    expect(p.daysLeft).toBe(26);
  });

  it('settles a trip so the pot pays back the person who paid', () => {
    const members = ['me', 'fanja', 'hery', 'toky', 'lova', 'nomena', 'tiana', 'rado'];
    const payments = Object.fromEntries(members.map((u) => [u, { status: 'paid' as const, method: 'MVola', at: 1 }]));
    const trip = { members, perPerson: 50000, payments };
    const expenses = [
      { amount: 120000, paidBy: 'pot', category: 'transport' },
      { amount: 120000, paidBy: 'pot', category: 'stay' },
      { amount: 80000, paidBy: 'pot', category: 'food' },
      { amount: 42000, paidBy: 'toky', category: 'food' },
    ];
    const t = tripTotals(trip, expenses);
    expect(t.collected).toBe(400000);
    expect(t.spent).toBe(362000);
    expect(t.owed).toEqual({ toky: 42000 });
    const s = settle(trip, expenses);
    expect(s.me).toBe(4750);
    expect(s.toky).toBe(46750);
  });

  it('asks people who have not paid to pay their share', () => {
    const trip = { members: ['a', 'b'], perPerson: 10000, payments: { a: { status: 'paid' as const, method: 'Cash', at: 1 } } };
    const s = settle(trip, [{ amount: 8000, paidBy: 'pot', category: 'food' }]);
    expect(s).toEqual({ a: 6000, b: -4000 });
  });
});

describe('space', () => {
  const base: TaskLite = { id: 'x', title: 't', due: null, time: null, beforeShift: false, repeat: 'none', remind: 'none', list: 'Work', done: false, doneAt: null, createdAt: 1 };

  it('groups tasks into overdue, today, upcoming, someday and done', () => {
    const g = groupTasks(
      [
        { ...base, id: '1', due: '2026-12-04' },
        { ...base, id: '2', due: '2026-12-05', time: '11:00' },
        { ...base, id: '3', due: '2026-12-09' },
        { ...base, id: '4' },
        { ...base, id: '5', done: true, doneAt: 3 },
      ],
      '2026-12-05',
    );
    expect([g.overdue, g.today, g.upcoming, g.someday, g.done].map((l) => l.map((t) => t.id))).toEqual([['1'], ['2'], ['3'], ['4'], ['5']]);
  });

  it('rolls repeating tasks forward past today', () => {
    expect(nextDue('2026-12-05', 'weekly', '2026-12-05')).toBe('2026-12-12');
    expect(nextDue('2026-11-01', 'daily', '2026-12-05')).toBe('2026-12-05');
    expect(nextDue('2026-01-31', 'monthly', '2026-02-01')).toBe('2026-02-28');
    expect(nextDue('2026-12-05', 'none', '2026-12-05')).toBeNull();
  });

  it('rings before the time or before the shift', () => {
    const at = taskRingAt({ due: '2026-12-05', time: '11:00', remind: '15', beforeShift: false }, null)!;
    expect(new Date(at).getHours()).toBe(10);
    expect(new Date(at).getMinutes()).toBe(45);
    const shift = taskRingAt({ due: '2026-12-05', time: null, remind: 'at', beforeShift: true }, '13:00')!;
    expect(new Date(shift).getHours()).toBe(12);
    expect(new Date(shift).getMinutes()).toBe(30);
    expect(taskRingAt({ due: null, time: null, remind: 'at', beforeShift: false }, null)).toBeNull();
    expect(untilText(135 * 60000)).toBe('2 h 15 min');
  });
});
