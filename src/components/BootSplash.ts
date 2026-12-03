const MIN_SPLASH_MS = 1700;
let hidden = false;

/** Fades out the splash from index.html once the app is ready, letting its animation finish first. */
export function hideBootSplash(): void {
  if (hidden) return;
  hidden = true;
  const el = document.getElementById('boot');
  if (!el) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = reduced ? 0 : Math.max(0, MIN_SPLASH_MS - performance.now());
  window.setTimeout(() => {
    el.classList.add('out');
    window.setTimeout(() => el.remove(), 400);
  }, wait);
}
