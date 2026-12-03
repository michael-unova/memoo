import { useEffect, useMemo, useState } from 'react';
import { watchStories } from '../data/stories';
import type { Story } from '../data/types';

const KEY = 'memoo.storiesSeen.v1';

function load(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

const seen = load();
const listeners = new Set<() => void>();

export function markStorySeenLocally(id: string): void {
  if (seen.has(id)) return;
  seen.add(id);
  try {
    localStorage.setItem(KEY, JSON.stringify([...seen].slice(-500)));
  } catch {
    // ignore
  }
  listeners.forEach((l) => l());
}

/** Active stories grouped by author, plus whether I have seen all of each person's stories. */
export function useStories() {
  const [stories, setStories] = useState<Story[]>([]);
  const [, setTick] = useState(0);
  useEffect(() => watchStories(setStories, () => setStories([])), []);
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  const byAuthor = useMemo(() => {
    const map = new Map<string, Story[]>();
    for (const s of stories) map.set(s.authorId, [...(map.get(s.authorId) ?? []), s]);
    return map;
  }, [stories]);
  const allSeen = (uid: string) => (byAuthor.get(uid) ?? []).every((s) => seen.has(s.id));
  return { stories, byAuthor, allSeen };
}
