import { useEffect, useRef, useState } from 'react';
import { REACTIONS, REACTION_EMOJI, REACTION_LABEL, topReactions, type ReactionKind } from '../lib/catalog';

const HOLD_MS = 380;

interface Props {
  mine: ReactionKind | null;
  counts: Partial<Record<ReactionKind, number>>;
  onReact: (k: ReactionKind | null) => void;
}

/** Tap to like (or remove your reaction). Press and hold to choose another emoji. */
export function ReactionButton({ mine, counts, onReact }: Props) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  const startHold = () => {
    held.current = false;
    timer.current = window.setTimeout(() => {
      held.current = true;
      setOpen(true);
      navigator.vibrate?.(15);
    }, HOLD_MS);
  };
  const endHold = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };

  const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);
  const top = topReactions(counts);

  return (
    <div ref={box} className="row" style={{ position: 'relative', justifyContent: 'space-between' }} data-noswipe>
      <button
        className={`reaction${mine ? ' on' : ''}`}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, userSelect: 'none', WebkitUserSelect: 'none', touchAction: 'manipulation' }}
        onPointerDown={startHold}
        onPointerUp={endHold}
        onPointerLeave={endHold}
        onPointerCancel={endHold}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (held.current) return;
          onReact(mine ? null : 'like');
        }}
        aria-label={mine ? `Your reaction: ${REACTION_LABEL[mine]}. Tap to remove, hold to change` : 'Like. Hold for more reactions'}
      >
        <span style={{ fontSize: 18, lineHeight: 1 }}>{REACTION_EMOJI[mine ?? 'like']}</span>
        {mine ? REACTION_LABEL[mine] : 'Like'}
      </button>
      <button className="reaction" style={{ background: 'transparent', padding: '0 6px' }} onClick={() => setOpen((o) => !o)} aria-label="Choose a reaction" aria-expanded={open}>
        <span style={{ letterSpacing: -3, fontSize: 15 }}>{top.length ? top.map((k) => REACTION_EMOJI[k]).join('') : ''}</span>
        <span style={{ marginLeft: top.length ? 6 : 0 }}>{total > 0 ? total : 'React'}</span>
      </button>

      {open && (
        <div className="reaction-picker" role="menu" aria-label="Reactions">
          {REACTIONS.map((k) => (
            <button
              key={k}
              role="menuitem"
              className={`reaction-choice${mine === k ? ' on' : ''}`}
              onClick={() => {
                onReact(mine === k ? null : k);
                setOpen(false);
              }}
            >
              <span className="emoji">{REACTION_EMOJI[k]}</span>
              <span className="name">{REACTION_LABEL[k]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
