import { useEffect } from 'react';

/*
 * One shared page-scroll lock for sheets, editors and viewers. Each open overlay adds one lock and
 * removes it when it closes, in any order, so the page can never stay frozen after overlays
 * open and close on top of each other.
 */
let locks = 0;

function apply() {
  document.body.style.overflow = locks > 0 ? 'hidden' : '';
}

export function lockScroll(): () => void {
  locks++;
  apply();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks = Math.max(0, locks - 1);
    apply();
  };
}

/** Safety net: if no overlay is on screen, the page must scroll. */
export function releaseStaleLocks(): void {
  if (document.querySelector('.sheet-backdrop, .photo-editor, .dialog-backdrop, .lightbox, .story-viewer')) return;
  locks = 0;
  apply();
}

export function useScrollLock(active: boolean): void {
  useEffect(() => (active ? lockScroll() : undefined), [active]);
}
