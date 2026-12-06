export type PostType = 'info' | 'urgent' | 'dresscode' | 'event';

export const POST_TYPES: Record<PostType, { label: string; fg: string; bg: string; bar: string; leadOnly: boolean; dated: boolean }> = {
  info: { label: 'Info', fg: '#3A3F4B', bg: '#EEE9E1', bar: '#C9C3B8', leadOnly: false, dated: false },
  event: { label: 'Event', fg: '#0A5E4D', bg: '#D7EFE8', bar: '#0E7C66', leadOnly: false, dated: true },
  dresscode: { label: 'Dress code', fg: '#4C2F99', bg: '#E8E1F7', bar: '#6D4BD1', leadOnly: false, dated: true },
  urgent: { label: 'Urgent', fg: '#A11D1D', bg: '#FDE2E2', bar: '#DC2626', leadOnly: true, dated: false },
};

export const POST_TYPE_ORDER: PostType[] = ['info', 'event', 'dresscode', 'urgent'];

export function isPostType(v: unknown): v is PostType {
  return typeof v === 'string' && v in POST_TYPES;
}

export type MoodKey =
  | 'loved' | 'inlove' | 'happy' | 'motivated' | 'busy' | 'overwhelmed' | 'sad' | 'tired' | 'custom';

export const MOODS: Record<Exclude<MoodKey, 'custom'>, { label: string; color: string; bg: string; fg: string }> = {
  loved: { label: 'Feeling loved', color: '#DB2777', bg: '#FCE7F3', fg: '#9D174D' },
  inlove: { label: 'In love', color: '#DB2777', bg: '#FCE7F3', fg: '#9D174D' },
  happy: { label: 'Happy', color: '#0E7C66', bg: '#D7EFE8', fg: '#0A5E4D' },
  motivated: { label: 'Motivated', color: '#0E7C66', bg: '#D7EFE8', fg: '#0A5E4D' },
  busy: { label: 'Busy', color: '#EA580C', bg: '#FDE7D3', fg: '#9A3412' },
  overwhelmed: { label: 'Overwhelmed', color: '#EA580C', bg: '#FDE7D3', fg: '#9A3412' },
  sad: { label: 'Sad', color: '#3B5BAD', bg: '#E0E7F5', fg: '#1E3A8A' },
  tired: { label: 'Tired', color: '#8A8E99', bg: '#EEE9E1', fg: '#3A3F4B' },
};

export const MOOD_ORDER = Object.keys(MOODS) as Exclude<MoodKey, 'custom'>[];

export const CUSTOM_MOOD = { color: '#6D4BD1', bg: '#E8E1F7', fg: '#4C2F99' };

export const MOOD_TTL_MS = 24 * 60 * 60 * 1000;

export interface Mood {
  key: MoodKey;
  text: string;
  expiresAt: number;
}

export function activeMood(m: Mood | null | undefined, now = Date.now()): Mood | null {
  if (!m || typeof m.expiresAt !== 'number' || m.expiresAt <= now) return null;
  return m;
}

export function moodStyle(m: Mood): { label: string; color: string; bg: string; fg: string } {
  if (m.key === 'custom') return { label: m.text, ...CUSTOM_MOOD };
  const base = MOODS[m.key];
  return { ...base, label: m.text || base.label };
}

export type EventKind = 'shift' | 'off' | 'leave' | 'event' | 'personal';

export const EVENT_KINDS: Record<EventKind, { label: string; bg: string; fg: string; bar: string }> = {
  shift: { label: 'Shift', bg: '#D7EFE8', fg: '#0A5E4D', bar: '#0E7C66' },
  off: { label: 'Day off', bg: '#EEE9E1', fg: '#3A3F4B', bar: '#8A8E99' },
  leave: { label: 'Leave', bg: '#FDF3C7', fg: '#7A5A00', bar: '#CA8A04' },
  event: { label: 'Team event', bg: '#E8E1F7', fg: '#4C2F99', bar: '#6D4BD1' },
  personal: { label: 'Personal', bg: '#FDE7D3', fg: '#9A3412', bar: '#C2410C' },
};

export const EVENT_KIND_ORDER: EventKind[] = ['shift', 'off', 'leave', 'event', 'personal'];

/**
 * Reactions. The 8 in the bar have a name; any other emoji is stored as "x" + its code points
 * in hex (for example "x1f973" for 🥳), so keys stay safe in Firestore field paths and rules.
 */
export const QUICK_REACTIONS = ['like', 'love', 'haha', 'wow', 'thanks', 'fire', 'party', 'strong'] as const;
/** Every named reaction, including ones no longer in the bar (old posts keep them). */
export const REACTIONS = [...QUICK_REACTIONS, 'sad'] as const;
export type NamedReaction = (typeof REACTIONS)[number];
/** A named reaction or an "x…" emoji key. */
export type ReactionKind = string;

export const REACTION_LABEL: Record<NamedReaction, string> = {
  like: 'Like',
  love: 'Love',
  haha: 'Haha',
  wow: 'Wow',
  thanks: 'Thanks',
  fire: 'Fire',
  party: 'Congrats',
  strong: 'Courage',
  sad: 'Sad',
};
export const REACTION_EMOJI: Record<NamedReaction, string> = {
  like: '\u{1F44D}',
  love: '❤️',
  haha: '\u{1F602}',
  wow: '\u{1F62E}',
  thanks: '\u{1F64F}',
  fire: '\u{1F525}',
  party: '\u{1F389}',
  strong: '\u{1F4AA}',
  sad: '\u{1F622}',
};

const NAMED = new Set<string>(REACTIONS);
const CUSTOM = /^x[0-9a-f]{2,6}(_[0-9a-f]{2,6}){0,9}$/;
/** Same pattern as firestore.rules. */
export const REACTION_PATTERN = new RegExp(`^(${REACTIONS.join('|')}|x[0-9a-f]{2,6}(_[0-9a-f]{2,6}){0,9})$`);

export function isReaction(k: unknown): k is ReactionKind {
  return typeof k === 'string' && (NAMED.has(k) || CUSTOM.test(k));
}

export function reactionEmoji(k: ReactionKind): string {
  if (NAMED.has(k)) return REACTION_EMOJI[k as NamedReaction];
  if (!CUSTOM.test(k)) return '';
  try {
    return String.fromCodePoint(...k.slice(1).split('_').map((h) => parseInt(h, 16)));
  } catch {
    return '';
  }
}

export function reactionLabel(k: ReactionKind): string {
  return NAMED.has(k) ? REACTION_LABEL[k as NamedReaction] : reactionEmoji(k);
}

/** The word shown next to the emoji on a button: empty for any-emoji reactions (the emoji says it all). */
export function reactionWord(k: ReactionKind): string {
  return NAMED.has(k) ? REACTION_LABEL[k as NamedReaction] : '';
}

/** The key for an emoji: its name when it is one of ours, otherwise "x" + code points. */
export function reactionKey(emoji: string): ReactionKey {
  const e = emoji.trim();
  const strip = (s: string) => s.replace(/️/g, '');
  for (const k of REACTIONS) if (strip(REACTION_EMOJI[k]) === strip(e)) return k;
  return `x${[...e].map((c) => c.codePointAt(0)!.toString(16)).join('_')}`;
}
type ReactionKey = ReactionKind;

/** Keeps only valid reactions from a uid → reaction map; old emoji values (Memoo o'clock) are converted. */
export function toReactionMap(v: unknown): Record<string, ReactionKind> {
  const out: Record<string, ReactionKind> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [uid, raw] of Object.entries(v as Record<string, unknown>)) {
    if (isReaction(raw)) out[uid] = raw;
    else if (typeof raw === 'string' && raw.length <= 16 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(raw)) {
      const k = reactionKey(raw);
      if (isReaction(k)) out[uid] = k;
    }
  }
  return out;
}

/** The most used reactions first, for the little summary under a post. */
export function topReactions(counts: Partial<Record<ReactionKind, number>>, max = 3): ReactionKind[] {
  return (Object.entries(counts) as [ReactionKind, number][])
    .filter(([k, n]) => n > 0 && isReaction(k))
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([k]) => k);
}

/* Jobs at work. Admins set them in Team admin. */
export type TitleKey = 'agent' | 'teamlead' | 'sup' | 'cdp' | 'manager' | 'trainer' | 'quality' | 'wfm' | 'hr' | 'it' | 'other';
export const TITLE_ORDER: TitleKey[] = ['agent', 'teamlead', 'sup', 'cdp', 'manager', 'trainer', 'quality', 'wfm', 'hr', 'it', 'other'];
export const TITLES: Record<TitleKey, { label: string; bg: string; fg: string; access: 'member' | 'lead' }> = {
  agent: { label: 'Agent', bg: '#EEE9E1', fg: '#3A3F4B', access: 'member' },
  teamlead: { label: 'Team Lead', bg: '#D7EFE8', fg: '#0A5E4D', access: 'lead' },
  sup: { label: 'Sup', bg: '#DCE8F5', fg: '#1E4E79', access: 'lead' },
  cdp: { label: 'Chef de Projet', bg: '#E8E1F7', fg: '#4C2F99', access: 'lead' },
  manager: { label: 'Manager', bg: '#FDE7D3', fg: '#9A3412', access: 'lead' },
  trainer: { label: 'Trainer', bg: '#FDF3C7', fg: '#7A5A00', access: 'member' },
  quality: { label: 'Quality', bg: '#FCE7F3', fg: '#9D174D', access: 'member' },
  wfm: { label: 'WFM', bg: '#E0F2FE', fg: '#075985', access: 'member' },
  hr: { label: 'HR', bg: '#FCE7F3', fg: '#831843', access: 'lead' },
  it: { label: 'IT', bg: '#E2E8F0', fg: '#1E293B', access: 'member' },
  other: { label: 'Other', bg: '#EEE9E1', fg: '#3A3F4B', access: 'member' },
};
export function isTitle(v: unknown): v is TitleKey {
  return typeof v === 'string' && (TITLE_ORDER as string[]).includes(v);
}
