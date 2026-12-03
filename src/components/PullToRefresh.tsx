import { useEffect, useRef, useState, type ReactNode } from 'react';
import { OrbitBubbles } from './Loader';

const TRIGGER = 70;

/** Pull down at the top of the page to refresh. Calls onRefresh and shows the orbiting bubbles. */
export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<void> | void; children: ReactNode }) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef<number | null>(null);

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      if (window.scrollY > 0 || busy) return;
      start.current = e.touches[0].clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (start.current == null) return;
      const d = e.touches[0].clientY - start.current;
      if (d > 0 && window.scrollY <= 0) setPull(Math.min(110, d * 0.5));
      else setPull(0);
    };
    const onEnd = async () => {
      if (start.current == null) return;
      start.current = null;
      if (pull >= TRIGGER * 0.8) {
        setBusy(true);
        setPull(64);
        try {
          await Promise.all([onRefresh(), new Promise((r) => setTimeout(r, 700))]);
        } finally {
          setBusy(false);
          setPull(0);
        }
      } else setPull(0);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
    };
  }, [pull, busy, onRefresh]);

  return (
    <>
      <div className="ptr" style={{ height: pull }} aria-hidden={!busy}>
        {pull > 10 && (
          <div className="ptr-ball" style={{ transform: `rotate(${busy ? 0 : pull * 3}deg)`, marginTop: 6 }}>
            {busy ? <OrbitBubbles /> : <OrbitStatic />}
          </div>
        )}
      </div>
      {children}
    </>
  );
}

function OrbitStatic() {
  return (
    <svg width="36" height="20" viewBox="0 0 44 24" aria-hidden="true">
      <circle cx="13" cy="12" r="7" fill="none" stroke="#0E7C66" strokeWidth="4" />
      <circle cx="31" cy="12" r="7" fill="none" stroke="#C2410C" strokeWidth="4" />
    </svg>
  );
}
