import { useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon';
import { Sheet } from './ui';
import { useApp } from '../AppContext';
import { addEvent, deleteEvent, watchEvents } from '../data/calendar';
import { errorText } from '../data/util';
import { EVENT_KINDS, EVENT_KIND_ORDER, type EventKind } from '../lib/catalog';
import { friendlyDate, isoDate, monthGrid } from '../lib/time';
import type { CalendarEvent } from '../data/types';

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function CalendarView({ uid, isMe, name }: { uid: string; isMe: boolean; name: string }) {
  const { toast } = useApp();
  const today = new Date();
  const [cursor, setCursor] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [selected, setSelected] = useState<string>(isoDate(today));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [adding, setAdding] = useState(false);

  const from = isoDate(new Date(cursor.y, cursor.m, 1));
  const to = isoDate(new Date(cursor.y, cursor.m + 1, 0));

  useEffect(() => watchEvents(uid, isMe, from, to, setEvents, () => setEvents([])), [uid, isMe, from, to]);

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const e of events) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return map;
  }, [events]);

  const grid = monthGrid(cursor.y, cursor.m);
  const monthName = new Date(cursor.y, cursor.m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const dayEvents = byDay.get(selected) ?? [];
  const upcoming = events.filter((e) => e.date >= isoDate(today)).slice(0, 4);
  const shown = byDay.has(selected) ? dayEvents : upcoming;

  const move = (delta: number) => {
    const d = new Date(cursor.y, cursor.m + delta, 1);
    setCursor({ y: d.getFullYear(), m: d.getMonth() });
  };

  return (
    <section className="card stack" aria-label={`${name}'s calendar`}>
      <div className="row">
        <strong className="grow" style={{ fontFamily: 'var(--display)', fontSize: 18 }}>
          {isMe ? 'My calendar' : `${name}'s calendar`}
        </strong>
        <button className="icon-btn soft" style={{ width: 36, height: 36 }} aria-label="Previous month" onClick={() => move(-1)}>
          <Icon name="back" size={18} />
        </button>
        <span className="small" style={{ minWidth: 96, textAlign: 'center', fontWeight: 600 }}>
          {monthName}
        </span>
        <button className="icon-btn soft" style={{ width: 36, height: 36 }} aria-label="Next month" onClick={() => move(1)}>
          <Icon name="chevron" size={18} />
        </button>
      </div>

      <div className="cal-grid">
        {DOW.map((d, i) => (
          <span key={i} className="cal-dow">
            {d}
          </span>
        ))}
        {grid.map((d, i) => {
          if (!d) return <span key={i} />;
          const iso = isoDate(d);
          const evs = byDay.get(iso) ?? [];
          const first = evs[0];
          const style = first ? { background: EVENT_KINDS[first.kind].bg, color: EVENT_KINDS[first.kind].fg } : undefined;
          return (
            <button
              key={i}
              className={`cal-day${iso === isoDate(today) ? ' today' : ''}${iso === selected ? ' selected' : ''}`}
              style={style}
              onClick={() => setSelected(iso)}
              aria-label={`${friendlyDate(iso)}${evs.length ? `, ${evs.length} items` : ''}`}
              aria-pressed={iso === selected}
            >
              {d.getDate()}
              {evs.length > 1 && (
                <span className="marks">
                  {evs.slice(0, 3).map((e) => (
                    <i key={e.id} style={{ background: EVENT_KINDS[e.kind].bar }} />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
        {EVENT_KIND_ORDER.map((k) => (
          <span key={k} className="row small" style={{ gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: EVENT_KINDS[k].bar }} />
            {EVENT_KINDS[k].label}
          </span>
        ))}
      </div>

      <div className="stack" style={{ gap: 8 }}>
        <span className="small muted" style={{ fontWeight: 600 }}>
          {byDay.has(selected) ? friendlyDate(selected) : upcoming.length ? 'Coming up' : `Nothing on ${friendlyDate(selected)}`}
        </span>
        {shown.map((e) => (
          <div key={e.id} className="event-row">
            <span className="bar" style={{ background: EVENT_KINDS[e.kind].bar }} />
            <div className="grow">
              <div style={{ fontWeight: 600, fontSize: 14 }}>{e.title}</div>
              <div className="small muted">
                {friendlyDate(e.date)}
                {e.start ? ` · ${e.start}${e.end ? ` to ${e.end}` : ''}` : ''}
                {isMe && e.visibility === 'me' ? ' · Only me' : ''}
              </div>
            </div>
            {isMe && (
              <button className="icon-btn plain" style={{ width: 36, height: 36 }} aria-label={`Delete ${e.title}`} onClick={() => deleteEvent(uid, e.id).catch((err) => toast(errorText(err)))}>
                <Icon name="trash" size={16} />
              </button>
            )}
          </div>
        ))}
      </div>

      {isMe && (
        <button className="btn btn-primary btn-block" onClick={() => setAdding(true)}>
          <Icon name="plus" size={18} /> Add to my calendar
        </button>
      )}
      {isMe && <AddEventSheet open={adding} date={selected} uid={uid} onClose={() => setAdding(false)} />}
    </section>
  );
}

function AddEventSheet({ open, date, uid, onClose }: { open: boolean; date: string; uid: string; onClose: () => void }) {
  const { toast } = useApp();
  const [kind, setKind] = useState<EventKind>('shift');
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(date);
  const [start, setStart] = useState('11:00');
  const [end, setEnd] = useState('20:00');
  const [visibility, setVisibility] = useState<'everyone' | 'me'>('everyone');
  const [busy, setBusy] = useState(false);

  useEffect(() => setDay(date), [date]);

  const save = async () => {
    const t = title.trim() || EVENT_KINDS[kind].label;
    setBusy(true);
    try {
      await addEvent(uid, { title: t, date: day, start: kind === 'off' ? '' : start, end: kind === 'off' ? '' : end, kind, visibility });
      setTitle('');
      onClose();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Add to my calendar">
      <div className="stack">
        <div className="segmented" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
          {EVENT_KIND_ORDER.map((k) => (
            <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {EVENT_KINDS[k].label}
            </button>
          ))}
        </div>
        <div className="field">
          <label htmlFor="ev-title">Title</label>
          <input id="ev-title" className="input" maxLength={80} placeholder={EVENT_KINDS[kind].label} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ev-date">Day</label>
          <input id="ev-date" type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
        {kind !== 'off' && (
          <div className="row">
            <div className="field grow">
              <label htmlFor="ev-start">From</label>
              <input id="ev-start" type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div className="field grow">
              <label htmlFor="ev-end">To</label>
              <input id="ev-end" type="time" className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </div>
        )}
        <div className="field">
          <span className="label">Who can see it</span>
          <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <button className={visibility === 'everyone' ? 'on' : ''} onClick={() => setVisibility('everyone')}>
              Everyone
            </button>
            <button className={visibility === 'me' ? 'on' : ''} onClick={() => setVisibility('me')}>
              Only me
            </button>
          </div>
        </div>
        <button className="btn btn-primary btn-lg btn-block" onClick={save} disabled={busy || !day}>
          {busy ? 'Saving' : 'Save'}
        </button>
      </div>
    </Sheet>
  );
}
