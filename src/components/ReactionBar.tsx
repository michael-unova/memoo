import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { QUICK_REACTIONS, reactionEmoji, reactionKey, reactionLabel, type ReactionKind } from '../lib/catalog';
import { Sheet } from './ui';

/* Hold, slide, release: the Facebook way to react. */

export const HOLD_MS = 350;
const MORE = '+';
const ITEMS: string[] = [...QUICK_REACTIONS, MORE];
const ITEM = 36;
const GAP = 1;
const PAD = 6;
const BAR_W = ITEMS.length * ITEM + (ITEMS.length - 1) * GAP + PAD * 2;
const BAR_H = ITEM + PAD * 2;
/** How far above or below the bar a finger may drift and still pick. */
const SLACK_ABOVE = 70;
const SLACK_BELOW = 90;
const MOVE_CANCEL = 10;

const buzz = (ms: number) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // no vibration on this phone
  }
};

interface BarState {
  x: number;
  top: number;
  below: boolean;
  tracking: boolean;
  startX: number;
  startY: number;
}

/** The phone sends a click right after the finger lifts: it must not hit what just opened (a menu's backdrop). */
function swallowNextClick() {
  const stop = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
    done();
  };
  const done = () => {
    window.clearTimeout(t);
    document.removeEventListener('click', stop, true);
  };
  const t = window.setTimeout(done, 450);
  document.addEventListener('click', stop, true);
}

export interface HoldReactOptions {
  mine: ReactionKind | null;
  onPick: (k: ReactionKind) => void;
  /** A quick tap on the trigger (for example: like / unlike). */
  onTap?: () => void;
  /** Finger lifted after a hold without choosing anything and without sliding (chat: opens the message menu). */
  onHoldRelease?: () => void;
  /** Called when the bar opens or closes (stories pause meanwhile). */
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
}

/**
 * Press and hold the trigger: the bar pops up. Slide to an emoji (it grows and shows its name) and let go to pick it.
 * Letting go elsewhere after sliding cancels; letting go without sliding keeps the bar open for a tap.
 */
export function useHoldReact(o: HoldReactOptions) {
  const opts = useRef(o);
  opts.current = o;
  const [bar, setBar] = useState<BarState | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const barRef = useRef<BarState | null>(null);
  const hoverRef = useRef<string | null>(null);
  const moved = useRef(false);
  const timer = useRef<number | null>(null);
  const press = useRef<{ x: number; y: number; id: number; el: HTMLElement } | null>(null);
  const held = useRef(false);

  const setOpen = (b: BarState | null) => {
    barRef.current = b;
    setBar(b);
    opts.current.onOpenChange?.(!!b || more);
  };
  const setHov = (h: string | null) => {
    if (h !== hoverRef.current && h) buzz(6);
    hoverRef.current = h;
    setHover(h);
  };

  const close = useCallback(() => {
    setHov(null);
    setOpen(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Opens the bar over an element. With tracking, the current finger keeps choosing until it is lifted. */
  const openAt = useCallback((el: Element, tracking: boolean, finger?: { x: number; y: number }) => {
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const cx = finger?.x ?? r.left + r.width / 2;
    const x = Math.max(8, Math.min(vw - BAR_W - 8, cx - BAR_W / 2));
    // Tall things (a photo): open near the finger instead of above the whole thing.
    const tall = !!finger && r.height > 120;
    const aTop = tall ? finger!.y - 50 : r.top;
    const aBottom = tall ? finger!.y + 50 : r.bottom;
    let top = aTop - BAR_H - 12;
    let below = false;
    if (top < 8 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-top')) || 0)) {
      top = Math.min(aBottom + 12, window.innerHeight - BAR_H - 8);
      below = true;
    }
    moved.current = false;
    setHov(null);
    setOpen({ x, top, below, tracking, startX: finger?.x ?? cx, startY: finger?.y ?? r.top });
    buzz(12);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const itemAt = (cx: number, cy: number): string | null => {
    const b = barRef.current;
    if (!b) return null;
    if (cy < b.top - SLACK_ABOVE || cy > b.top + BAR_H + SLACK_BELOW) return null;
    const i = Math.floor((cx - b.x - PAD) / (ITEM + GAP));
    if (i < 0 || i >= ITEMS.length) return null;
    return ITEMS[i];
  };

  const choose = (k: string) => {
    close();
    if (k === MORE) {
      setMore(true);
      opts.current.onOpenChange?.(true);
      return;
    }
    buzz(18);
    opts.current.onPick(k);
  };

  // While the finger that opened the bar is down: follow it, stop the page from scrolling, pick on release.
  useEffect(() => {
    if (!bar?.tracking) return;
    const move = (e: PointerEvent) => {
      const b = barRef.current;
      if (!b) return;
      if (Math.abs(e.clientX - b.startX) > MOVE_CANCEL || Math.abs(e.clientY - b.startY) > MOVE_CANCEL) moved.current = true;
      setHov(itemAt(e.clientX, e.clientY));
    };
    const up = (e: PointerEvent) => {
      swallowNextClick();
      const k = itemAt(e.clientX, e.clientY) ?? hoverRef.current;
      const b = barRef.current;
      if (k && (moved.current || e.pointerType === 'mouse')) return choose(k);
      if (moved.current) return close();
      // Lifted without sliding: keep the bar for a tap (or open the message menu).
      if (opts.current.onHoldRelease) {
        close();
        opts.current.onHoldRelease();
      } else if (b) setOpen({ ...b, tracking: false });
    };
    const cancel = () => close();
    const noScroll = (e: TouchEvent) => e.cancelable && e.preventDefault();
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('touchmove', noScroll, { passive: false });
    return () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('touchmove', noScroll);
    };
  }, [bar?.tracking]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bar open for tapping: a tap outside closes it, and so does scrolling.
  useEffect(() => {
    if (!bar || bar.tracking) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.('.rx-bar')) return;
      close();
    };
    const onScroll = () => close();
    const t = window.setTimeout(() => {
      document.addEventListener('pointerdown', outside, true);
      window.addEventListener('scroll', onScroll, true);
    }, 0);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [bar, close]);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  const clearTimer = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };

  const trigger = {
    onPointerDown: (e: RPointerEvent<HTMLElement>) => {
      if (opts.current.disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
      held.current = false;
      press.current = { x: e.clientX, y: e.clientY, id: e.pointerId, el: e.currentTarget };
      clearTimer();
      timer.current = window.setTimeout(() => {
        const p = press.current;
        if (!p) return;
        held.current = true;
        openAt(p.el, true, { x: p.x, y: p.y });
      }, HOLD_MS);
    },
    onPointerMove: (e: RPointerEvent<HTMLElement>) => {
      const p = press.current;
      if (!p || barRef.current) return;
      if (Math.abs(e.clientX - p.x) > MOVE_CANCEL || Math.abs(e.clientY - p.y) > MOVE_CANCEL) {
        clearTimer();
        press.current = null;
      }
    },
    onPointerUp: () => {
      clearTimer();
      press.current = null;
    },
    onPointerCancel: () => {
      clearTimer();
      press.current = null;
    },
    onClick: (e: RMouseEvent) => {
      if (held.current) {
        held.current = false;
        e.preventDefault();
        return;
      }
      opts.current.onTap?.();
    },
    onContextMenu: (e: RMouseEvent) => e.preventDefault(),
    style: { touchAction: 'manipulation', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' } as CSSProperties,
  };

  const layer = (
    <>
      {bar && <BarView bar={bar} hover={hover} mine={o.mine} onTap={choose} />}
      <EmojiSheet
        open={more}
        onClose={() => {
          setMore(false);
          opts.current.onOpenChange?.(false);
        }}
        onPick={(k) => {
          setMore(false);
          opts.current.onOpenChange?.(false);
          buzz(18);
          opts.current.onPick(k);
        }}
      />
    </>
  );

  return { trigger, layer, openAt, close, isOpen: !!bar || more };
}

function BarView({ bar, hover, mine, onTap }: { bar: BarState; hover: string | null; mine: ReactionKind | null; onTap: (k: string) => void }) {
  const hi = hover ? ITEMS.indexOf(hover) : -1;
  return createPortal(
    <div className={`rx-bar${bar.below ? ' below' : ''}${hover ? ' hovering' : ''}`} style={{ left: bar.x, top: bar.top, width: BAR_W, height: BAR_H }} role="menu" aria-label="Choose a reaction">
      {ITEMS.map((k, i) => {
        const on = k === hover;
        const near = hi >= 0 && Math.abs(i - hi) === 1;
        return (
          <button
            key={k}
            type="button"
            role="menuitem"
            className={`rx-item${on ? ' on' : ''}${near ? ' near' : ''}${k === mine ? ' mine' : ''}`}
            style={{ animationDelay: `${i * 22}ms`, width: ITEM, height: ITEM }}
            onClick={() => onTap(k)}
            aria-label={k === MORE ? 'More emojis' : reactionLabel(k)}
          >
            {k === MORE ? <span className="rx-more">+</span> : <span className="rx-emoji">{reactionEmoji(k)}</span>}
            {on && <span className="rx-name">{k === MORE ? 'More' : reactionLabel(k)}</span>}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}

/* Any emoji, with the ones you used last first. */

const RECENT_KEY = 'memoo.recentEmoji.v1';

function loadRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 24) : [];
  } catch {
    return [];
  }
}

function saveRecent(e: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...loadRecent().filter((x) => x !== e)].slice(0, 24)));
  } catch {
    // private mode
  }
}

const GROUPS: { name: string; list: string }[] = [
  { name: 'Faces', list: '😀 😃 😄 😁 😆 🥹 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 😎 🥳 🤗 🤭 🫢 🤫 🤔 🫡 🤨 😐 😑 😶 🫠 😏 😒 🙄 😬 😮‍💨 😌 😔 😪 😴 😷 🤒 🤕 🥴 😵 🤯 🥱 😕 🫤 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 😤 😡 😠 🤬 😈 💀 🤡 👻 👽 🤖 💩 🙈 🙉 🙊' },
  { name: 'Hands', list: '👍 👎 👏 🙌 🫶 👐 🤲 🤝 🙏 ✌️ 🤞 🫰 🤟 🤘 👌 🤌 🤏 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤙 💪 🦾 ✍️ 👀 🫦 🧠' },
  { name: 'Hearts', list: '❤️ 🧡 💛 💚 💙 💜 🤎 🖤 🤍 🩷 🩵 💔 ❤️‍🔥 ❤️‍🩹 💕 💞 💓 💗 💖 💘 💝 💯 💢 💥 💫 💦 💤 ✨ ⭐ 🌟 🔥 ⚡ 🌈 ☀️' },
  { name: 'Fun', list: '🎉 🎊 🎂 🎁 🎈 🏆 🥇 🏅 🎯 🎮 🎲 ♟️ 🃏 🎵 🎶 🎤 🎧 📸 🎬 ⚽ 🏀 🏐 🥊 🚀 👑 💎 💰 🧧 🍀 🌹 🌸 🌻 🌴 🦋' },
  { name: 'Food', list: '☕ 🍵 🧋 🥤 🍺 🍷 🍕 🍔 🍟 🌭 🍿 🍜 🍝 🍚 🍛 🍣 🥟 🍗 🥩 🥗 🥑 🍌 🍎 🍉 🍓 🍍 🥭 🍫 🍩 🍪 🍰 🧁 🍦' },
  { name: 'Things', list: '💻 📱 ☎️ 🎧 ⏰ ⌛ 📅 📌 📎 ✏️ 📝 📚 💡 🔔 📢 💬 💭 🗯️ ✅ ❌ ⚠️ ❓ ❗ 🆗 🆒 🆕 🔝 🐐 🦁 🐶 🐱 🐼 🐵 🦄 🐝 🐢' },
];

export function EmojiSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (k: ReactionKind) => void }) {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    if (open) setRecent(loadRecent());
  }, [open]);
  const groups = useMemo(() => GROUPS.map((g) => ({ name: g.name, list: g.list.split(' ').filter(Boolean) })), []);
  const pick = (e: string) => {
    saveRecent(e);
    onPick(reactionKey(e));
  };
  const grid = (list: string[]) => (
    <div className="emoji-grid">
      {list.map((e) => (
        <button key={e} type="button" onClick={() => pick(e)} aria-label={e}>
          {e}
        </button>
      ))}
    </div>
  );
  return (
    <Sheet open={open} onClose={onClose} title="React with any emoji">
      <div className="stack" style={{ gap: 12 }}>
        {recent.length > 0 && (
          <section className="stack" style={{ gap: 6 }}>
            <b className="small muted">Recent</b>
            {grid(recent)}
          </section>
        )}
        {groups.map((g) => (
          <section key={g.name} className="stack" style={{ gap: 6 }}>
            <b className="small muted">{g.name}</b>
            {grid(g.list)}
          </section>
        ))}
      </div>
    </Sheet>
  );
}

/** A row of the 8 reactions plus "+", for tapping (message menu, story). */
export function ReactionTapRow({ mine, onPick, dark, names = true }: { mine: ReactionKind | null; onPick: (k: ReactionKind) => void; dark?: boolean; names?: boolean }) {
  const [more, setMore] = useState(false);
  return (
    <>
      <div className={`reaction-row${dark ? ' dark' : ''}`} role="group" aria-label="React">
        {QUICK_REACTIONS.map((k) => (
          <button key={k} type="button" className={`reaction-choice${mine === k ? ' on' : ''}`} onClick={() => (buzz(12), onPick(k))} aria-pressed={mine === k} aria-label={reactionLabel(k)}>
            <span className="emoji">{reactionEmoji(k)}</span>
            {names && <span className="name">{reactionLabel(k)}</span>}
          </button>
        ))}
        <button type="button" className={`reaction-choice${mine && !(QUICK_REACTIONS as readonly string[]).includes(mine) ? ' on' : ''}`} onClick={() => setMore(true)} aria-label="More emojis">
          <span className="emoji">{mine && !(QUICK_REACTIONS as readonly string[]).includes(mine) ? reactionEmoji(mine) : <span className="rx-more small">+</span>}</span>
          {names && <span className="name">More</span>}
        </button>
      </div>
      <EmojiSheet
        open={more}
        onClose={() => setMore(false)}
        onPick={(k) => {
          setMore(false);
          onPick(k);
        }}
      />
    </>
  );
}

/** Replays a little pop each time the value changes. */
export function Pop({ value, children }: { value: unknown; children: ReactNode }) {
  const first = useRef(true);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setN((x) => x + 1);
  }, [value]);
  return (
    <span key={n} className={n ? 'rx-pop' : undefined} style={{ display: 'inline-flex' }}>
      {children}
    </span>
  );
}
