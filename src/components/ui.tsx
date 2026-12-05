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

/** Tabs that look like a pill switch. */
export function Segmented<T extends string>({ value, options, onChange, label, small }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string; small?: boolean }) {
  return (
    <div className={`seg${small ? ' seg-sm' : ''}`} role="tablist" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`toggle${on ? ' on' : ''}`} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}

export function Ring({ pct, size = 56, width = 7, color = 'var(--teal)', track = 'var(--sand)', children }: { pct: number; size?: number; width?: number; color?: string; track?: string; children?: ReactNode }) {
  const r = (size - width) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  return (
    <span className="ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={width} />
        {p > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={`${(c * p) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray 0.5s ease' }} />}
      </svg>
      <span className="ring-center">{children}</span>
    </span>
  );
}

export function Bar({ pct, color = 'var(--teal)', track = 'var(--sand)', height = 8 }: { pct: number; color?: string; track?: string; height?: number }) {
  return (
    <span className="bar" style={{ height, background: track, borderRadius: height }} role="presentation">
      <span style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color, borderRadius: height }} />
    </span>
  );
}

/** A small titled block inside a sheet or a screen. */
export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="field-label">{children}</span>;
}
