import { useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon';
import { Sheet } from './ui';
import { Bubbles } from './Loader';
import { ChoiceField, DateField, TimeField } from './Pickers';
import { useApp } from '../AppContext';
import { addEvent, deleteEvent, saveScheduleConfig, setSchedule, watchEvents, watchScheduleConfig } from '../data/calendar';
import { errorText } from '../data/util';
import { EVENT_KINDS, EVENT_KIND_ORDER, type EventKind } from '../lib/catalog';
import { DEFAULT_CONFIG, MAX_PRESETS, SCHEDULE_KINDS, fillMonthPlan, presetLabel, type Preset, type ScheduleConfig } from '../lib/schedule';
import { friendlyDate, isoDate, monthGrid } from '../lib/time';
import type { CalendarEvent } from '../data/types';

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function PresetChip({ p, onClick, disabled }: { p: Preset; onClick: () => void; disabled?: boolean }) {
  const k = EVENT_KINDS[p.kind];
  return (
    <button className="chip" disabled={disabled} onClick={onClick} style={{ background: k.bg, color: k.fg, height: 'auto', minHeight: 40, padding: '6px 12px', lineHeight: 1.2, textAlign: 'left' }}>
      <span style={{ display: 'block', fontWeight: 700 }}>{p.label}</span>
      {p.kind === 'shift' && p.start && (
        <span style={{ display: 'block', fontSize: 11, fontWeight: 500 }}>
          {p.start} to {p.end}
        </span>
      )}
    </button>
  );
}

export function CalendarView({ uid, isMe, name }: { uid: string; isMe: boolean; name: string }) {
  const { toast } = useApp();
  const today = new Date();
  const todayIso = isoDate(today);
  const [cursor, setCursor] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [selected, setSelected] = useState<string>(todayIso);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [cfg, setCfg] = useState<ScheduleConfig>(DEFAULT_CONFIG);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [week, setWeek] = useState(false);

  const from = isoDate(new Date(cursor.y, cursor.m, 1));
  const to = isoDate(new Date(cursor.y, cursor.m + 1, 0));

  useEffect(() => watchEvents(uid, isMe, from, to, setEvents, () => setEvents([])), [uid, isMe, from, to]);
  useEffect(() => (isMe ? watchScheduleConfig(uid, setCfg) : undefined), [uid, isMe]);

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const e of events) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return map;
  }, [events]);

  const grid = monthGrid(cursor.y, cursor.m);
  const monthName = new Date(cursor.y, cursor.m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const monthShort = new Date(cursor.y, cursor.m, 1).toLocaleDateString('en-GB', { month: 'long' });
  const dayEvents = byDay.get(selected) ?? [];
  const upcoming = events.filter((e) => e.date >= todayIso).slice(0, 4);
  const shown = byDay.has(selected) ? dayEvents : upcoming;
  const daySchedule = dayEvents.find((e) => SCHEDULE_KINDS.includes(e.kind));

  const move = (delta: number) => {
    const d = new Date(cursor.y, cursor.m + delta, 1);
    setCursor({ y: d.getFullYear(), m: d.getMonth() });
    setPicked(new Set());
  };

  const apply = async (days: string[], preset: Preset | null) => {
    if (days.length === 0) return;
    setBusy(true);
    try {
      await setSchedule(uid, days, preset, events);
      if (days.length > 1) toast(preset ? `${preset.label} set on ${days.length} days` : `Cleared ${days.length} days`);
      setPicked(new Set());
      setSelecting(false);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const fillMonth = async () => {
    const plan = fillMonthPlan(cursor.y, cursor.m, cfg, events, todayIso);
    const total = [...plan.values()].reduce((a, d) => a + d.length, 0);
    if (total === 0) return toast(`Every day of ${monthShort} already has a schedule`);
    setBusy(true);
    try {
      for (const [pid, days] of plan) {
        const preset = cfg.presets.find((p) => p.id === pid);
        if (preset) await setSchedule(uid, days, preset, []);
      }
      toast(`${monthShort} filled: ${total} days`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (iso: string) => {
    const next = new Set(picked);
    if (next.has(iso)) next.delete(iso);
    else next.add(iso);
    setPicked(next);
  };
  const pickWhere = (test: (d: Date) => boolean) => setPicked(new Set(grid.filter((d): d is Date => !!d && test(d)).map(isoDate)));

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

      {isMe && !selecting && (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-soft grow" style={{ height: 40, fontSize: 13 }} onClick={() => setSelecting(true)}>
            <Icon name="check" size={16} /> Select days
          </button>
          <button className="btn btn-soft grow" style={{ height: 40, fontSize: 13 }} onClick={() => setWeek(true)}>
            <Icon name="clock" size={16} /> My usual week
          </button>
        </div>
      )}

      {selecting && (
        <div className="stack" style={{ gap: 8, padding: 10, borderRadius: 14, background: 'var(--teal-soft)' }}>
          <div className="row">
            <strong className="grow small">{picked.size ? `${picked.size} day${picked.size > 1 ? 's' : ''} selected` : 'Tap the days to change'}</strong>
            <button className="btn btn-ghost" style={{ height: 32, fontSize: 13 }} onClick={() => { setSelecting(false); setPicked(new Set()); }}>
              Cancel
            </button>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button className="chip" onClick={() => pickWhere((d) => d.getDay() >= 1 && d.getDay() <= 5)}>Weekdays</button>
            <button className="chip" onClick={() => pickWhere((d) => d.getDay() === 0 || d.getDay() === 6)}>Weekends</button>
            <button className="chip" onClick={() => pickWhere(() => true)}>Whole month</button>
            {picked.size > 0 && <button className="chip" onClick={() => setPicked(new Set())}>None</button>}
          </div>
        </div>
      )}

      <div className="cal-grid" data-noswipe={selecting ? '' : undefined}>
        {DOW.map((d, i) => (
          <span key={i} className="cal-dow">
            {d}
          </span>
        ))}
        {grid.map((d, i) => {
          if (!d) return <span key={i} />;
          const iso = isoDate(d);
          const evs = byDay.get(iso) ?? [];
          const first = evs.find((e) => SCHEDULE_KINDS.includes(e.kind)) ?? evs[0];
          const on = picked.has(iso);
          const style = first ? { background: EVENT_KINDS[first.kind].bg, color: EVENT_KINDS[first.kind].fg } : undefined;
          return (
            <button
              key={i}
              className={`cal-day${iso === todayIso ? ' today' : ''}${!selecting && iso === selected ? ' selected' : ''}${on ? ' picked' : ''}`}
              style={style}
              onClick={() => (selecting ? toggle(iso) : setSelected(iso))}
              aria-label={`${friendlyDate(iso)}${evs.length ? `, ${evs.map((e) => e.title).join(', ')}` : ''}`}
              aria-pressed={selecting ? on : iso === selected}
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

      {selecting ? (
        <div className="stack" style={{ gap: 8 }}>
          <span className="small muted" style={{ fontWeight: 600 }}>
            Set the selected days to
          </span>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {cfg.presets.map((p) => (
              <PresetChip key={p.id} p={p} disabled={busy || picked.size === 0} onClick={() => apply([...picked], p)} />
            ))}
            <button className="chip" disabled={busy || picked.size === 0} onClick={() => apply([...picked], null)} style={{ minHeight: 40 }}>
              Clear
            </button>
          </div>
          {busy && <Bubbles size={30} label="Saving" />}
        </div>
      ) : (
        <>
          <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
            {EVENT_KIND_ORDER.map((k) => (
              <span key={k} className="row small" style={{ gap: 5 }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: EVENT_KINDS[k].bar }} />
                {EVENT_KINDS[k].label}
              </span>
            ))}
          </div>

          {isMe && (
            <div className="stack" style={{ gap: 8, padding: 10, borderRadius: 14, background: 'var(--sand-2)' }}>
              <span className="small" style={{ fontWeight: 600 }}>
                {friendlyDate(selected)}: {daySchedule ? presetLabel({ id: '', label: daySchedule.title, kind: daySchedule.kind as Preset['kind'], start: daySchedule.start, end: daySchedule.end }) : 'no schedule yet'}
              </span>
              <div className="row" style={{ gap: 8, overflowX: 'auto', paddingBottom: 2 }} data-noswipe>
                {cfg.presets.map((p) => (
                  <PresetChip key={p.id} p={p} disabled={busy} onClick={() => apply([selected], p)} />
                ))}
                {daySchedule && (
                  <button className="chip" disabled={busy} onClick={() => apply([selected], null)} style={{ minHeight: 40, flexShrink: 0 }}>
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}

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
            <div className="row" style={{ gap: 8 }}>
              <button className="btn btn-soft grow" onClick={fillMonth} disabled={busy}>
                {busy ? <Bubbles size={26} /> : `Fill ${monthShort} with my week`}
              </button>
              <button className="btn btn-primary grow" onClick={() => setAdding(true)}>
                <Icon name="plus" size={18} /> Event
              </button>
            </div>
          )}
        </>
      )}

      {isMe && <AddEventSheet open={adding} date={selected} uid={uid} onClose={() => setAdding(false)} />}
      {isMe && <UsualWeekSheet open={week} uid={uid} cfg={cfg} onClose={() => setWeek(false)} />}
    </section>
  );
}

function UsualWeekSheet({ open, uid, cfg, onClose }: { open: boolean; uid: string; cfg: ScheduleConfig; onClose: () => void }) {
  const { toast } = useApp();
  const [draft, setDraft] = useState<ScheduleConfig>(cfg);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setDraft(cfg);
  }, [open, cfg]);

  const setPreset = (id: string, next: Partial<Preset>) => setDraft({ ...draft, presets: draft.presets.map((p) => (p.id === id ? { ...p, ...next } : p)) });
  const removePreset = (id: string) => setDraft({ presets: draft.presets.filter((p) => p.id !== id), week: draft.week.map((w) => (w === id ? null : w)) });
  const addPreset = () => setDraft({ ...draft, presets: [...draft.presets, { id: `p${Date.now().toString(36)}`, label: 'Late shift', kind: 'shift', start: '13:00', end: '22:00' }] });

  const save = async () => {
    setBusy(true);
    try {
      await saveScheduleConfig(uid, draft);
      toast('Usual week saved');
      onClose();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const options = [{ value: '', label: 'Nothing' }, ...draft.presets.map((p) => ({ value: p.id, label: presetLabel(p) }))];

  return (
    <Sheet open={open} onClose={onClose} title="My usual week">
      <div className="stack">
        <div className="section-label" style={{ margin: 0 }}>
          My shift types
        </div>
        {draft.presets.map((p) => (
          <div key={p.id} className="stack" style={{ gap: 6, padding: 10, borderRadius: 14, background: EVENT_KINDS[p.kind].bg }}>
            <div className="row" style={{ gap: 8 }}>
              <input className="input grow" maxLength={30} value={p.label} onChange={(e) => setPreset(p.id, { label: e.target.value })} aria-label="Name" style={{ height: 42 }} />
              {draft.presets.length > 1 && (
                <button className="icon-btn plain" aria-label={`Remove ${p.label}`} onClick={() => removePreset(p.id)}>
                  <Icon name="trash" size={16} />
                </button>
              )}
            </div>
            {p.kind === 'shift' && (
              <div className="row" style={{ gap: 8 }}>
                <TimeField id={`${p.id}-s`} label="From" value={p.start} onChange={(v) => setPreset(p.id, { start: v })} />
                <TimeField id={`${p.id}-e`} label="To" value={p.end} onChange={(v) => setPreset(p.id, { end: v })} />
              </div>
            )}
          </div>
        ))}
        {draft.presets.length < MAX_PRESETS && (
          <button className="btn btn-ghost" onClick={addPreset}>
            <Icon name="plus" size={16} /> Add a shift type
          </button>
        )}

        <div className="section-label" style={{ margin: '6px 0 0' }}>
          Each week I usually have
        </div>
        <div className="list" style={{ background: 'var(--sand-2)' }}>
          {DAY_NAMES.map((d, i) => (
            <div key={d} className="list-item" style={{ minHeight: 52 }}>
              <span className="grow title">{d}</span>
              <ChoiceField
                label={d}
                value={draft.week[i] ?? ''}
                options={options}
                onChange={(v) => setDraft({ ...draft, week: draft.week.map((w, j) => (j === i ? v || null : w)) })}
              />
            </div>
          ))}
        </div>
        <span className="hint">Then tap "Fill with my week" on your calendar. Days you already set are kept.</span>
        <button className="btn btn-primary btn-lg btn-block" onClick={save} disabled={busy}>
          {busy ? 'Saving' : 'Save'}
        </button>
      </div>
    </Sheet>
  );
}

const ADD_KINDS: EventKind[] = ['event', 'personal', 'shift', 'leave'];

function AddEventSheet({ open, date, uid, onClose }: { open: boolean; date: string; uid: string; onClose: () => void }) {
  const { toast } = useApp();
  const [kind, setKind] = useState<EventKind>('event');
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(date);
  const [allDay, setAllDay] = useState(false);
  const [start, setStart] = useState('11:00');
  const [end, setEnd] = useState('12:00');
  const [visibility, setVisibility] = useState<'everyone' | 'me'>('everyone');
  const [busy, setBusy] = useState(false);

  useEffect(() => setDay(date), [date]);
  const timed = kind !== 'leave' && !allDay;

  const save = async () => {
    const t = title.trim() || EVENT_KINDS[kind].label;
    if (timed && end <= start) return toast('The end time must be after the start');
    setBusy(true);
    try {
      await addEvent(uid, { title: t, date: day, start: timed ? start : '', end: timed ? end : '', kind, visibility });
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
        <div className="segmented" style={{ gridTemplateColumns: `repeat(${ADD_KINDS.length}, 1fr)` }}>
          {ADD_KINDS.map((k) => (
            <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k === 'shift' ? 'Other shift' : EVENT_KINDS[k].label}
            </button>
          ))}
        </div>
        <div className="field">
          <label htmlFor="ev-title">Title</label>
          <input id="ev-title" className="input" maxLength={80} placeholder={kind === 'event' ? 'Example: Team lunch' : EVENT_KINDS[kind].label} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <DateField id="ev-date" label="Day" value={day} onChange={(v) => setDay(v ?? date)} />
        {kind !== 'leave' && (
          <label className="row small" style={{ gap: 10 }}>
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} style={{ width: 20, height: 20, margin: 0, accentColor: 'var(--teal)' }} />
            All day
          </label>
        )}
        {timed && (
          <div className="row">
            <TimeField id="ev-start" label="From" value={start} onChange={setStart} />
            <TimeField id="ev-end" label="To" value={end} onChange={setEnd} />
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
