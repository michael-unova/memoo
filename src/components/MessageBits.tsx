import { useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { Sheet } from './ui';
import { REACTIONS, REACTION_EMOJI, REACTION_LABEL, type ReactionKind } from '../lib/catalog';
import type { Message, MessageQuote } from '../data/types';

const SWIPE_REPLY = 56;
const HOLD_MS = 420;

/**
 * A message row you can swipe left or right to reply, or press and hold for reactions and actions.
 * Vertical scrolling stays native (touch-action: pan-y).
 */
export function SwipeRow({ mine, onReply, onHold, children }: { mine: boolean; onReply: () => void; onHold: () => void; children: ReactNode }) {
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const horizontal = useRef<boolean | null>(null);
  const hold = useRef<number | null>(null);
  const held = useRef(false);

  const clearHold = () => {
    if (hold.current) window.clearTimeout(hold.current);
    hold.current = null;
  };
  const reset = () => {
    clearHold();
    start.current = null;
    horizontal.current = null;
    setDx(0);
  };

  return (
    <div
      className={`swipe-row ${mine ? 'mine' : 'theirs'}`}
      style={{ touchAction: 'pan-y' }}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        horizontal.current = null;
        held.current = false;
        clearHold();
        hold.current = window.setTimeout(() => {
          held.current = true;
          navigator.vibrate?.(15);
          onHold();
          reset();
        }, HOLD_MS);
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s || s.id !== e.pointerId) return;
        const mx = e.clientX - s.x;
        const my = e.clientY - s.y;
        if (Math.abs(mx) > 8 || Math.abs(my) > 8) clearHold();
        if (horizontal.current === null && (Math.abs(mx) > 10 || Math.abs(my) > 10)) horizontal.current = Math.abs(mx) > Math.abs(my) * 1.4;
        if (horizontal.current) setDx(Math.max(-90, Math.min(90, mx)));
      }}
      onPointerUp={() => {
        const replied = Math.abs(dx) >= SWIPE_REPLY;
        reset();
        if (replied) {
          navigator.vibrate?.(10);
          onReply();
        }
      }}
      onPointerCancel={reset}
      onClickCapture={(e) => {
        // A long press must not also open the photo or a link.
        if (held.current) {
          e.preventDefault();
          e.stopPropagation();
          held.current = false;
        }
      }}
      onContextMenu={(e) => {
        // Android fires this after a long press too: open the actions only once.
        e.preventDefault();
        clearHold();
        if (held.current) return;
        held.current = true;
        onHold();
      }}
    >
      <span className="swipe-hint" aria-hidden="true" style={{ opacity: Math.min(1, Math.abs(dx) / SWIPE_REPLY), [dx >= 0 ? 'left' : 'right']: 4 }}>
        <Icon name="reply" size={18} />
      </span>
      <div style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dx ? 'none' : 'transform 0.18s ease-out', display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start', gap: 3 }}>
        {children}
      </div>
    </div>
  );
}

/** The quoted message shown inside a reply, and above the composer while writing one. */
export function QuoteBlock({ quote, name, onClick, onClose, dark }: { quote: MessageQuote; name: string; onClick?: () => void; onClose?: () => void; dark?: boolean }) {
  return (
    <div className={`quote${dark ? ' dark' : ''}`}>
      <button type="button" className="quote-body" onClick={onClick} disabled={!onClick} aria-label={`Reply to ${name}: ${quote.text}`}>
        <span className="quote-name">{name}</span>
        <span className="quote-text">
          {quote.kind === 'image' && <Icon name="image" size={13} />}
          {quote.kind === 'voice' && <Icon name="mic" size={13} />}
          {quote.text || (quote.kind === 'image' ? 'Photo' : quote.kind === 'voice' ? 'Voice note' : '')}
        </span>
      </button>
      {onClose && (
        <button type="button" className="icon-btn plain" style={{ width: 32, height: 32 }} aria-label="Cancel reply" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  );
}

/** Emoji chips under a message or comment. Tap one to add or remove your own. */
export function ReactionChips({ reactions, me, onToggle, names }: { reactions: Record<string, ReactionKind>; me: string; onToggle: (k: ReactionKind) => void; names?: (uid: string) => string }) {
  const counts = new Map<ReactionKind, string[]>();
  for (const [uid, k] of Object.entries(reactions)) counts.set(k, [...(counts.get(k) ?? []), uid]);
  if (counts.size === 0) return null;
  return (
    <div className="reaction-chips">
      {REACTIONS.filter((k) => counts.has(k)).map((k) => {
        const who = counts.get(k)!;
        const on = who.includes(me);
        const label = `${REACTION_LABEL[k]}: ${names ? who.map(names).join(', ') : who.length}`;
        return (
          <button key={k} type="button" className={`reaction-chip${on ? ' on' : ''}`} onClick={() => onToggle(k)} aria-pressed={on} aria-label={label} title={label}>
            <span>{REACTION_EMOJI[k]}</span>
            {who.length > 1 && <span className="n">{who.length}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Row of the six reactions with their names, used in action sheets and on stories. */
export function ReactionRow({ mine, onPick, dark }: { mine: ReactionKind | null; onPick: (k: ReactionKind) => void; dark?: boolean }) {
  return (
    <div className={`reaction-row${dark ? ' dark' : ''}`} role="group" aria-label="React">
      {REACTIONS.map((k) => (
        <button key={k} type="button" className={`reaction-choice${mine === k ? ' on' : ''}`} onClick={() => onPick(k)} aria-pressed={mine === k}>
          <span className="emoji">{REACTION_EMOJI[k]}</span>
          <span className="name">{REACTION_LABEL[k]}</span>
        </button>
      ))}
    </div>
  );
}

interface ActionsProps {
  message: Message | null;
  me: string;
  onClose: () => void;
  onReact: (k: ReactionKind | null) => void;
  onReply: () => void;
  onCopy: () => void;
  onDeleteForEveryone: () => void;
  onDeleteForMe: () => void;
}

/** What you can do with one message: react, reply, copy, delete. */
export function MessageActions({ message, me, onClose, onReact, onReply, onCopy, onDeleteForEveryone, onDeleteForMe }: ActionsProps) {
  if (!message) return null;
  const mineMsg = message.senderId === me;
  const myReaction = message.reactions[me] ?? null;
  const canCopy = !message.deleted && !!message.text;
  return (
    <Sheet open onClose={onClose} title="Message">
      <div className="stack">
        {!message.deleted && (
          <ReactionRow
            mine={myReaction}
            onPick={(k) => {
              onReact(myReaction === k ? null : k);
              onClose();
            }}
          />
        )}
        <div className="list">
          {!message.deleted && (
            <button className="list-item" style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left' }} onClick={() => (onReply(), onClose())}>
              <Icon name="reply" size={20} />
              <span className="grow title">Reply</span>
            </button>
          )}
          {canCopy && (
            <button className="list-item" style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left' }} onClick={() => (onCopy(), onClose())}>
              <Icon name="copy" size={20} />
              <span className="grow title">Copy text</span>
            </button>
          )}
          {mineMsg && !message.deleted && !message.pending && (
            <button className="list-item" style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left', color: 'var(--danger, #B91C1C)' }} onClick={onDeleteForEveryone}>
              <Icon name="trash" size={20} />
              <span className="grow title">Delete for everyone</span>
            </button>
          )}
          <button className="list-item" style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left', color: 'var(--danger, #B91C1C)' }} onClick={onDeleteForMe}>
            <Icon name="trash" size={20} />
            <span className="grow title">Delete for me</span>
          </button>
        </div>
      </div>
    </Sheet>
  );
}
