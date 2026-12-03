import { lockScroll } from '../lib/scrollLock';
import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from './Icon';
import { BubbleLoader } from './Loader';
import { activeMood, moodStyle } from '../lib/catalog';
import type { Member } from '../data/types';

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const unlock = lockScroll();
    return () => {
      window.removeEventListener('keydown', onKey);
      unlock();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        {title && <h2>{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function Lightbox({ src, onClose }: { src: string | null; onClose: () => void }) {
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const unlock = lockScroll();
    return () => {
      window.removeEventListener('keydown', onKey);
      unlock();
    };
  }, [src, onClose]);
  if (!src) return null;
  return (
    <div className="lightbox" onClick={onClose} role="dialog" aria-modal="true" aria-label="Photo">
      <img src={src} alt="" />
      <button className="icon-btn close" aria-label="Close photo" onClick={onClose}>
        <Icon name="close" />
      </button>
    </div>
  );
}

export function BackButton({ to }: { to?: string }) {
  const nav = useNavigate();
  return (
    <button
      className="icon-btn plain"
      aria-label="Back"
      onClick={() => {
        if (to) nav(to);
        else if (window.history.length > 1) nav(-1);
        else nav('/');
      }}
    >
      <Icon name="back" />
    </button>
  );
}

export function Spinner({ text }: { text?: string }) {
  return <BubbleLoader text={text} />;
}

export function MoodChip({ member }: { member: Member | undefined | null }) {
  const mood = activeMood(member?.mood);
  if (!mood) return null;
  const s = moodStyle(mood);
  return (
    <span className="mood-chip" style={{ background: s.bg, color: s.fg }}>
      <span style={{ width: 8, height: 8, borderRadius: 4, background: s.color }} />
      {s.label}
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong style={{ color: 'var(--ink)', fontSize: 16 }}>{title}</strong>
      {children}
    </div>
  );
}
