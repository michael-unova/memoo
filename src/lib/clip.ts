/** Song part rules: a clip is at least 5 s and at most 60 s long. */
export const MAX_CLIP = 60;
export const MIN_CLIP = 5;
export const DEFAULT_CLIP = 30;

/** "1:02" or "62" or "1.02" to seconds. Returns null when it cannot be read. */
export function parseClock(text: string): number | null {
  const t = text.trim().replace(/[.,h]/g, ':');
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const m = t.match(/^(\d{1,3}):(\d{1,2})$/);
  if (!m) return null;
  const sec = Number(m[2]);
  if (sec > 59) return null;
  return Number(m[1]) * 60 + sec;
}

/** Keeps a part inside the song and between MIN_CLIP and MAX_CLIP seconds. */
export function clampClip(start: number, end: number, total: number, moved: 'start' | 'end' | 'both' = 'both'): { start: number; end: number } {
  const len = total > 0 ? total : Math.max(end, start + MIN_CLIP);
  let s = Math.max(0, Math.round(start));
  let e = Math.round(end);
  if (moved === 'both') {
    const size = Math.min(Math.max(e - s, MIN_CLIP), MAX_CLIP, len);
    s = Math.min(s, Math.max(0, len - size));
    return { start: s, end: Math.round(s + size) };
  }
  e = Math.min(Math.max(e, 0), len);
  s = Math.min(s, len);
  if (moved === 'start') {
    if (e - s < MIN_CLIP) s = Math.max(0, e - MIN_CLIP);
    if (e - s > MAX_CLIP) e = s + MAX_CLIP;
    if (e - s < MIN_CLIP) e = Math.min(len, s + MIN_CLIP);
  } else {
    if (e - s < MIN_CLIP) e = Math.min(len, s + MIN_CLIP);
    if (e - s > MAX_CLIP) s = e - MAX_CLIP;
    if (e - s < MIN_CLIP) s = Math.max(0, e - MIN_CLIP);
  }
  return { start: s, end: e };
}

/** The end of a saved part, for songs saved before parts existed. */
export function clipEnd(start: number, end: number | null | undefined): number {
  if (typeof end === 'number' && end > start) return Math.min(end, start + MAX_CLIP);
  return start + DEFAULT_CLIP;
}
