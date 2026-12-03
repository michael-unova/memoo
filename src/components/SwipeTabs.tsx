import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export const MAIN_TABS = ['/', '/chats', '/albums', '/games', '/me'];

const MIN_DISTANCE = 70;
const MAX_TIME = 700;

/** Elements where a sideways swipe belongs to the content, not to the tab switch. */
function blocked(el: EventTarget | null): boolean {
  let node = el instanceof Element ? el : null;
  while (node && node !== document.body) {
    if (node.matches('[data-noswipe], input, textarea, iframe, .sheet, .dialog, .lightbox, .chips, .stories, .ptr')) return true;
    const style = window.getComputedStyle(node);
    if ((style.overflowX === 'auto' || style.overflowX === 'scroll') && node.scrollWidth > node.clientWidth + 4) return true;
    node = node.parentElement;
  }
  return false;
}

/** Swipe left or right on the main screens to move between Feed, Chats, Albums, Games and Me. */
export function SwipeTabs({ children }: { children: ReactNode }) {
  const loc = useLocation();
  const nav = useNavigate();
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  const [dir, setDir] = useState<'left' | 'right' | null>(null);
  const index = MAIN_TABS.indexOf(loc.pathname);
  const prev = useRef(index);

  // Slide in from the side of the tab we came from, whether by swipe or by tapping the nav bar.
  useEffect(() => {
    if (prev.current >= 0 && index >= 0 && prev.current !== index) setDir(index > prev.current ? 'left' : 'right');
    prev.current = index;
  }, [index]);

  useEffect(() => {
    if (index < 0) return;
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || blocked(e.target)) {
        start.current = null;
        return;
      }
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    };
    const onEnd = (e: TouchEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Date.now() - s.t > MAX_TIME || Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 2) return;
      const next = dx < 0 ? index + 1 : index - 1;
      if (next < 0 || next >= MAIN_TABS.length) return;
      nav(MAIN_TABS[next]);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
    };
  }, [index, nav]);

  return (
    <div key={loc.pathname} className={dir && index >= 0 ? `swipe-in-${dir}` : undefined} onAnimationEnd={() => setDir(null)} style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {children}
    </div>
  );
}
