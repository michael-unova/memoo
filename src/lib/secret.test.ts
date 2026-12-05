import { describe, expect, it } from 'vitest';
import { circleOrder, drawCircle } from './secret';

describe('secret friend draw', () => {
  it('gives everyone exactly one person, never themselves, in one circle', () => {
    for (let n = 3; n <= 30; n++) {
      const members = Array.from({ length: n }, (_, i) => `u${i}`);
      const pairs = drawCircle(members);
      const to = Object.values(pairs);
      expect(Object.keys(pairs).sort()).toEqual([...members].sort());
      expect(new Set(to).size).toBe(n);
      members.forEach((u) => expect(pairs[u]).not.toBe(u));
      const order = circleOrder(Object.entries(pairs).map(([from, t]) => ({ from, to: t })));
      expect(order.length).toBe(n);
    }
  });
});
