/** Conversation id for a one-to-one chat: both uids sorted, joined with "_". */
export function dmId(a: string, b: string): string {
  if (!a || !b || a === b) throw new Error('A direct chat needs two different people');
  return [a, b].sort().join('_');
}

export function isDmId(id: string): boolean {
  return id.split('_').length === 2 && !id.startsWith('g_');
}

/** Other member of a direct chat, or null when the id is not a direct chat of `me`. */
export function dmPeer(id: string, me: string): string | null {
  const parts = id.split('_');
  if (parts.length !== 2) return null;
  if (parts[0] === me) return parts[1];
  if (parts[1] === me) return parts[0];
  return null;
}

export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;

/** Lower-case nickname as stored for uniqueness. Strips a leading @ and spaces. */
export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

/** Returns an error message, or null when the nickname is valid. */
export function handleError(raw: string): string | null {
  const h = normalizeHandle(raw);
  if (h.length < HANDLE_MIN) return `At least ${HANDLE_MIN} characters`;
  if (h.length > HANDLE_MAX) return `At most ${HANDLE_MAX} characters`;
  if (!/^[a-z0-9._]+$/.test(h)) return 'Only letters, numbers, dot and underscore';
  if (/^[._]|[._]$/.test(h)) return 'Cannot start or end with a dot or underscore';
  if (/[._]{2}/.test(h)) return 'No two dots or underscores in a row';
  return null;
}

export function preferredNameError(raw: string): string | null {
  const v = raw.trim();
  if (v.length < 2) return 'At least 2 characters';
  if (v.length > 30) return 'At most 30 characters';
  return null;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/** Short random id for files and list items. */
export function randomId(): string {
  const a = new Uint8Array(10);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 16);
}
