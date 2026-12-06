import { describe, expect, it } from 'vitest';
import { REACTION_PATTERN, isReaction, reactionEmoji, reactionKey, reactionLabel, toReactionMap, topReactions } from './catalog';

describe('reactions', () => {
  it('names our own and encodes any other emoji safely', () => {
    expect(reactionKey('😂')).toBe('haha');
    expect(reactionKey('❤️')).toBe('love');
    expect(reactionKey('❤')).toBe('love');
    expect(reactionKey('🥳')).toBe('x1f973');
    expect(reactionKey('❤️‍🔥')).toBe('x2764_fe0f_200d_1f525');
    for (const e of ['🥳', '❤️‍🔥', '🫶', '👍🏽', '☕', '🇲🇬']) {
      const k = reactionKey(e);
      expect(isReaction(k)).toBe(true);
      expect(REACTION_PATTERN.test(k)).toBe(true);
      expect(reactionEmoji(k)).toBe(e);
    }
  });
  it('rejects junk', () => {
    for (const k of ['', 'LIKE', 'x', 'xzz', 'x1f973; drop', 'reactions.me', '__proto__']) expect(isReaction(k)).toBe(false);
  });
  it('labels and ranks', () => {
    expect(reactionLabel('party')).toBe('Congrats');
    expect(reactionLabel('x1f973')).toBe('🥳');
    expect(topReactions({ like: 2, haha: 5, x1f973: 3, bogus: 9 })).toEqual(['haha', 'x1f973', 'like']);
  });
  it('reads old Memoo o\'clock emoji values', () => {
    expect(toReactionMap({ a: '😂', b: '🔥', c: 'love', d: 42, e: 'nope' })).toEqual({ a: 'haha', b: 'fire', c: 'love' });
  });
});
