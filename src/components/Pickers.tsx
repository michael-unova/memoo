import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { Sheet } from './ui';
import { friendlyDate, isoDate, monthGrid, parseIsoDate } from '../lib/time';

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface DateFieldProps {
  id: string;
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  min?: string;
  optional?: boolean;
  placeholder?: string;
}

/** Date field that opens Memoo's own calendar sheet instead of the phone's picker. */
export function DateField({ id, label, value, onChange, min, optional, placeholder = 'Choose a day' }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="row">
        <button id={id} type="button" className="input row grow" style={{ textAlign: 'left', gap: 10, color: value ? 'var(--ink)' : 'var(--muted)' }} onClick={() => setOpen(true)}>
          <Icon name="calendar" size={18} style={{ color: 'var(--teal)' }} />
          {value ? friendlyDate(value) : placeholder}
        </button>
        {optional && value && (
          <button type="button" className="icon-btn soft" aria-label={`Clear ${label}`} onClick={() => onChange(null)}>
            <Icon name="close" size={18} />
          </button>
        )}
      </div>
      <DateSheet open={open} title={label} value={value} min={min} onClose={() => setOpen(false)} onPick={(v) => (onChange(v), setOpen(false))} />
    </div>
  );
}

export function DateSheet({ open, title, value, min, onClose, onPick }: { open: boolean; title: string; value: string | null; min?: string; onClose: () => void; onPick: (v: string) => void }) {
  const base = value ? parseIsoDate(value) : new Date();
  const [cursor, setCursor] = useState({ y: base.getFullYear(), m: base.getMonth() });
  useEffect(() => {
    if (open) {
      const b = value ? parseIsoDate(value) : new Date();
      setCursor({ y: b.getFullYear(), m: b.getMonth() });
    }
  }, [open, value]);
  const move = (d: number) => {
    const x = new Date(cursor.y, cursor.m + d, 1);
    setCursor({ y: x.getFullYear(), m: x.getMonth() });
  };
  const today = isoDate(new Date());
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="stack">
        <div className="row">
          <button type="button" className="icon-btn soft" aria-label="Previous month" onClick={() => move(-1)}>
            <Icon name="back" size={18} />
          </button>
          <strong className="grow" style={{ textAlign: 'center' }}>
            {new Date(cursor.y, cursor.m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
          </strong>
          <button type="button" className="icon-btn soft" aria-label="Next month" onClick={() => move(1)}>
            <Icon name="chevron" size={18} />
          </button>
        </div>
        <div className="cal-grid">
          {DOW.map((d, i) => (
            <span key={i} className="cal-dow">
              {d}
            </span>
          ))}
          {monthGrid(cursor.y, cursor.m).map((d, i) => {
            if (!d) return <span key={i} />;
            const iso = isoDate(d);
            const disabled = !!min && iso < min;
            return (
              <button
                type="button"
                key={i}
                disabled={disabled}
                className={`cal-day${iso === today ? ' today' : ''}${iso === value ? ' selected' : ''}`}
                style={{ height: 44, opacity: disabled ? 0.35 : 1 }}
                onClick={() => onPick(iso)}
                aria-label={friendlyDate(iso)}
              >
                {d.getDate()}
              </button>
            );
          })}
        </div>
        <button type="button" className="btn btn-soft btn-block" onClick={() => onPick(today)} disabled={!!min && today < min}>
          Today
        </button>
      </div>
    </Sheet>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = ['00', '15', '30', '45'];

/** Time field with big tap targets: pick the hour, then the minutes. */
export function TimeField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [h, m] = (value || '11:00').split(':');
  const [hour, setHour] = useState(h);
  useEffect(() => setHour(h), [h, open]);
  return (
    <div className="field grow">
      <label htmlFor={id}>{label}</label>
      <button id={id} type="button" className="input" style={{ textAlign: 'left', fontFamily: 'var(--display)', fontWeight: 700, fontSize: 18 }} onClick={() => setOpen(true)}>
        {value || '--:--'}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <div className="stack">
          <span className="label">Hour</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
            {HOURS.map((x) => (
              <button type="button" key={x} className={`btn ${x === hour ? 'btn-dark' : 'btn-soft'}`} style={{ height: 44, padding: 0 }} onClick={() => setHour(x)}>
                {x}
              </button>
            ))}
          </div>
          <span className="label">Minutes</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {MINUTES.map((x) => (
              <button
                type="button"
                key={x}
                className={`btn ${hour === h && x === m ? 'btn-primary' : 'btn-soft'}`}
                style={{ height: 48 }}
                onClick={() => {
                  onChange(`${hour}:${x}`);
                  setOpen(false);
                }}
              >
                {hour}:{x}
              </button>
            ))}
          </div>
        </div>
      </Sheet>
    </div>
  );
}

/** App-styled replacement for a native <select>. */
export function ChoiceField<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <>
      <button type="button" className="btn btn-soft" style={{ height: 38, padding: '0 10px', fontSize: 13 }} aria-label={`${label}: ${current?.label ?? ''}`} onClick={() => setOpen(true)}>
        {current?.label} <Icon name="down" size={14} />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <div className="list" style={{ background: 'var(--sand-2)' }}>
          {options.map((o) => (
            <button
              type="button"
              key={o.value}
              className="list-item"
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              <span className="grow title">{o.label}</span>
              {o.value === value && <Icon name="check" style={{ color: 'var(--teal)' }} />}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}
