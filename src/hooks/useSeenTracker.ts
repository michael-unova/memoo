import { useEffect, useRef } from 'react';
import { alreadySeen, markSeen } from '../data/posts';

const VISIBLE_MS = 2000;

/**
 * Marks a post as seen once 60% of it (or half the screen, for tall posts) stays visible for 2 seconds
 * while the app is in the foreground. Authors never count as viewers.
 */
export function useSeenTracker(postId: string, me: string, authorId: string) {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || authorId === me || alreadySeen(postId)) return;
    let timer: number | null = null;
    let visible = false;

    const arm = () => {
      if (timer || !visible || document.visibilityState !== 'visible') return;
      timer = window.setTimeout(() => {
        timer = null;
        if (visible && document.visibilityState === 'visible') {
          markSeen(postId, me).catch(() => undefined);
          obs.disconnect();
        }
      }, VISIBLE_MS);
    };
    const disarm = () => {
      if (timer) window.clearTimeout(timer);
      timer = null;
    };

    const obs = new IntersectionObserver(
      ([entry]) => {
        const viewport = entry.rootBounds?.height ?? window.innerHeight;
        visible = entry.isIntersecting && (entry.intersectionRatio >= 0.6 || entry.intersectionRect.height >= viewport * 0.5);
        if (visible) arm();
        else disarm();
      },
      { threshold: [0, 0.2, 0.4, 0.6, 0.8, 1] },
    );
    obs.observe(el);
    const onVis = () => (document.visibilityState === 'visible' ? arm() : disarm());
    document.addEventListener('visibilitychange', onVis);
    return () => {
      disarm();
      obs.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [postId, me, authorId]);

  return ref;
}
