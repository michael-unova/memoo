import { useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon';
import { Sheet } from './ui';
import { Bubbles } from './Loader';
import { DateField, TimeField } from './Pickers';
import { useAsk } from './Dialog';
import { useApp } from '../AppContext';
import { addEvent, applyScheduleOps, deleteEvent, setSchedule, watchEvents, watchScheduleConfig } from '../data/calendar';
import { errorText } from '../data/util';
import { EVENT_KINDS, type EventKind } from '../lib/catalog';
import { DEFAULT_CONFIG, SCHEDULE_KINDS, addDays, copyWeekOps, scheduleOps, weekDays, weekPlan, weekStart, workStatus, type Preset, type ScheduleConfig } from '../lib/schedule';
import { friendlyDate, isoDate, parseIsoDate } from '../lib/time';
import type { CalendarEvent } from '../data/types';
import { watchTasks, type Task } from '../data/space';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const PILL: Record<'shift' | 'off' | 'leave', { bg: string; fg: string }> = {
  shift: { bg: '#D7EFE8', fg: '#0A5E4D' },
  off: { bg: '#E4DED4', fg: '#3A3F4B' },
  leave: { bg: '#FDF3C7', fg: '#7A5A00' },
};

interface Hours {
  start: string;
  end: string;
  label: string;
}

function scheduleLabel(e: CalendarEvent): string {
  if (e.kind === 'shift') return e.start ? `${e.title || 'Shift'} ${e.start} to ${e.end}` : e.title || 'Shift';
  return e.kind === 'off' ? 'Day off' : 'Leave';
}

function shortDay(iso: string): string {
  return parseIsoDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Hours to offer: this week's and last week's shifts first, then the person's shift types. */
function hoursChoices(events: CalendarEvent[], cfg: ScheduleConfig): Hours[] {
  const out: Hours[] = [];
  const add = (h: Hours) => {
    if (h.start && h.end && !out.some((o) => o.start === h.start && o.end === h.end)) out.push(h);
  };
  events.filter((e) => e.kind === 'shift').forEach((e) => add({ start: e.start, end: e.end, label: e.title || 'Shift' }));
  cfg.presets.filter((p) => p.kind === 'shift').forEach((p) => add({ start: p.start, end: p.end, label: p.label }));
  return out.slice(0, 4);
}

export function CalendarView({ uid, isMe, name }: { uid: string; isMe: boolean; name: string }) {
  const { toast } = useApp();
  const ask = useAsk();
  const now = new Date();
  const todayIso = isoDate(now);
  const thisWeek = weekStart(now);
  const [start, setStart] = useState<Date>(thisWeek);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [cfg, setCfg] = useState<ScheduleConfig>(DEFAULT_CONFIG);
  const [day, setDay] = useState<string | null>(null);
  const [setting, setSetting] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => (isMe ? watchTasks(uid, setTasks, () => setTasks([])) : undefined), [uid, isMe]);

  const from = isoDate(addDays(start, -7));
  const to = isoDate(addDays(start, 13));
  useEffect(() => watchEvents(uid, isMe, from, to, setEvents, () => setEvents([])), [uid, isMe, from, to]);
  useEffect(() => (isMe ? watchScheduleConfig(uid, setCfg) : undefined), [uid, isMe]);

  const days = weekDays(start);
  const lastDays = weekDays(addDays(start, -7));
  const nextDays = weekDays(addDays(start, 7));
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const e of events) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return map;
  }, [events]);
  const scheduleOf = (iso: string) => (byDay.get(iso) ?? []).find((e) => SCHEDULE_KINDS.includes(e.kind));
  const weekSet = days.some((d) => scheduleOf(d));
  const lastSet = lastDays.some((d) => scheduleOf(d));
  const nextSet = nextDays.some((d) => scheduleOf(d));
  const offset = Math.round((start.getTime() - thisWeek.getTime()) / (7 * 86400000));
  const weekName = offset === 0 ? 'This week' : offset === 1 ? 'Next week' : offset === -1 ? 'Last week' : '';
  const status = workStatus(scheduleOf(todayIso), now);
  const weekEvents = events.filter((e) => days.includes(e.date) || lastDays.includes(e.date));
  const choices = hoursChoices(weekEvents, cfg);

  const run = async (fn: () => Promise<void>, done?: string) => {
    setBusy(true);
    try {
      await fn();
      if (done) toast(done);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const copyToNext = async () => {
    if (!weekSet) return toast('Set this week first');
    if (nextSet && !(await ask('Replace next week?', 'Replace', 'Next week already has a schedule. It will be replaced by a copy of this week.'))) return;
    await run(() => applyScheduleOps(uid, copyWeekOps(events, start, addDays(start, 7))), 'Copied to next week');
    setStart(addDays(start, 7));
  };

  return (
    <section className="card stack" style={{ gap: 8 }} aria-label={isMe ? 'My week' : `${name}'s week`}>
      <div className="row">
        <div className="grow" style={{ minWidth: 0 }}>
          <strong style={{ fontFamily: 'var(--display)', fontSize: 18 }}>{isMe ? 'My week' : `${name}'s week`}</strong>
          {!isMe && status && (
            <div className="small" style={{ color: status.startsWith('Working') ? 'var(--teal)' : 'var(--muted)', fontWeight: 600 }}>
              {status}
            </div>
          )}
        </div>
        {isMe && (
          <button className="btn btn-primary" style={{ height: 40, padding: '0 14px', gap: 6, fontSize: 14 }} onClick={() => setAdding(todayIso)}>
            <Icon name="plus" size={18} stroke={2.4} /> Event
          </button>
        )}
      </div>

      <div className="row" style={{ gap: 8, background: 'var(--sand-2)', borderRadius: 18, padding: 6 }}>
        <button className="icon-btn" style={{ background: 'var(--paper)' }} aria-label="Previous week" onClick={() => setStart(addDays(start, -7))}>
          <Icon name="back" size={20} />
        </button>
        <button className="grow" onClick={() => setStart(thisWeek)} style={{ border: 0, background: 'transparent', textAlign: 'center', padding: 0, color: 'inherit' }} aria-label="Go to this week">
          <span style={{ display: 'block', fontWeight: 700, fontSize: 15 }}>
            Sun {shortDay(days[0])} to Sat {shortDay(days[6])}
          </span>
          <span className="small muted">
            {weekName}
            {!weekSet ? `${weekName ? ' · ' : ''}not set yet` : ''}
          </span>
        </button>
        <button className="icon-btn" style={{ background: 'var(--paper)' }} aria-label="Next week" onClick={() => setStart(addDays(start, 7))}>
          <Icon name="chevron" size={20} />
        </button>
      </div>

      {isMe && !weekSet && (
        <button className="btn btn-primary btn-block" style={{ minHeight: 50, height: 'auto', padding: '8px 12px', whiteSpace: 'normal' }} onClick={() => setSetting(true)}>
          <Icon name="calendar" size={18} /> Set this week
        </button>
      )}

      {days.map((iso, i) => {
        const sch = scheduleOf(iso);
        const others = (byDay.get(iso) ?? []).filter((e) => !SCHEDULE_KINDS.includes(e.kind));
        const today = iso === todayIso;
        const pill = sch ? PILL[sch.kind as 'shift' | 'off' | 'leave'] : null;
        const content = (
          <>
            <span style={{ width: 44, display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
              <span className="small" style={{ fontWeight: 600, color: 'var(--ink-soft)' }}>
                {DOW[i]}
              </span>
              <span style={{ fontFamily: 'var(--display)', fontSize: 22, fontWeight: 700, lineHeight: 1.1 }}>{parseIsoDate(iso).getDate()}</span>
              {today && <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--teal)', letterSpacing: 0.5 }}>TODAY</span>}
            </span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4, minWidth: 0 }}>
              {sch && pill ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', minHeight: 34, padding: '4px 14px', borderRadius: 17, background: pill.bg, color: pill.fg, fontSize: 14, fontWeight: 700 }}>{scheduleLabel(sch)}</span>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', minHeight: 34, padding: '4px 14px', borderRadius: 17, border: '1.5px dashed var(--line-2)', color: 'var(--muted)', fontSize: 14, fontWeight: 600 }}>Not set</span>
              )}
              {isMe &&
                tasks
                  .filter((t) => t.due === iso)
                  .slice(0, 3)
                  .map((t) => (
                    <span key={t.id} className="row small" style={{ gap: 6, color: t.done ? 'var(--faint)' : '#1E4E8C', fontWeight: 600, textDecoration: t.done ? 'line-through' : undefined }}>
                      <span style={{ width: 10, height: 10, borderRadius: 3, border: '2px solid #2F6FD6', background: t.done ? '#2F6FD6' : 'transparent', flexShrink: 0 }} />
                      <span className="ellipsis">
                        {t.title}
                        {t.beforeShift ? ' · before shift' : t.time ? ` ${t.time}` : ''}
                      </span>
                    </span>
                  ))}
              {others.map((e) => (
                <span key={e.id} className="row small" style={{ gap: 6, color: EVENT_KINDS[e.kind].fg, fontWeight: 600 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 4, background: EVENT_KINDS[e.kind].bar, flexShrink: 0 }} />
                  <span className="ellipsis">
                    {e.title}
                    {e.start ? ` ${e.start}` : ''}
                  </span>
                </span>
              ))}
            </span>
            {isMe && <Icon name="chevron" size={18} style={{ color: 'var(--muted)', flexShrink: 0 }} />}
          </>
        );
        const style = { display: 'flex', alignItems: 'center', gap: 12, padding: '9px 10px', borderRadius: 16, background: 'var(--sand-2)', width: '100%', textAlign: 'left' as const, color: 'inherit', boxShadow: today ? 'inset 0 0 0 2px var(--teal)' : undefined };
        return isMe ? (
          <button key={iso} onClick={() => setDay(iso)} style={{ ...style, border: 0 }} aria-label={`${friendlyDate(iso)}: ${sch ? scheduleLabel(sch) : 'not set'}`}>
            {content}
          </button>
        ) : (
          <div key={iso} style={style}>
            {content}
          </div>
        );
      })}

      {isMe && weekSet && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 2 }}>
          <button className="btn btn-soft" style={{ minHeight: 46, height: 'auto', padding: '6px 8px', whiteSpace: 'normal', lineHeight: 1.2 }} onClick={() => setSetting(true)} disabled={busy}>
            <Icon name="edit" size={17} /> Change the week
          </button>
          <button className="btn btn-soft" style={{ minHeight: 46, height: 'auto', padding: '6px 8px', whiteSpace: 'normal', lineHeight: 1.2 }} onClick={copyToNext} disabled={busy}>
            {busy ? <Bubbles size={26} /> : 'Copy to next week'}
          </button>
        </div>
      )}
      {!isMe && <span className="small muted" style={{ textAlign: 'center' }}>Only what {name} shares with the team is shown.</span>}
      {isMe && tasks.some((t) => days.includes(t.due ?? '')) && <span className="small muted" style={{ textAlign: 'center' }}>Blue squares are your tasks. Only you see them.</span>}

      {isMe && (
        <>
          <DaySheet
            iso={day}
            uid={uid}
            events={events}
            choices={choices}
            onAddEvent={(d) => {
              setDay(null);
              setAdding(d);
            }}
            onClose={() => setDay(null)}
          />
          <SetWeekSheet open={setting} uid={uid} start={start} events={events} choices={choices} lastSet={lastSet} onClose={() => setSetting(false)} />
          <AddEventSheet open={adding !== null} date={adding ?? todayIso} uid={uid} onClose={() => setAdding(null)} />
        </>
      )}
    </section>
  );
}

function DaySheet({ iso, uid, events, choices, onAddEvent, onClose }: { iso: string | null; uid: string; events: CalendarEvent[]; choices: Hours[]; onAddEvent: (iso: string) => void; onClose: () => void }) {
  const { toast } = useApp();
  const [other, setOther] = useState(false);
  const [start, setStart] = useState('13:00');
  const [end, setEnd] = useState('22:00');
  const [busy, setBusy] = useState(false);
  useEffect(() => setOther(false), [iso]);
  if (!iso) return null;
  const dayEvents = events.filter((e) => e.date === iso);
  const sch = dayEvents.find((e) => SCHEDULE_KINDS.includes(e.kind));
  const others = dayEvents.filter((e) => !SCHEDULE_KINDS.includes(e.kind));
  const shifts = (choices.length ? choices : [{ start: '11:00', end: '20:00', label: 'Shift' }]).slice(0, 2);

  const pick = async (preset: Preset | null) => {
    setBusy(true);
    try {
      await setSchedule(uid, [iso], preset, events);
      onClose();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const isOn = (kind: string, s = '', e = '') => !!sch && sch.kind === kind && (kind !== 'shift' || (sch.start === s && sch.end === e));
  const big = (on: boolean, bg: string, fg: string) => ({ minHeight: 64, height: 'auto', borderRadius: 16, background: bg, color: fg, fontSize: 16, fontWeight: 700, flexDirection: 'column' as const, gap: 2, boxShadow: on ? 'inset 0 0 0 2.5px var(--ink)' : undefined, border: 0 });

  return (
    <Sheet open onClose={onClose} title={parseIsoDate(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}>
      <div className="stack">
        <div className="small muted" style={{ marginTop: -6 }}>
          Now: {sch ? scheduleLabel(sch) : 'not set'}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          {shifts.map((h, i) => (
            <button key={`${h.start}-${h.end}`} className="btn" disabled={busy} onClick={() => pick({ id: 'x', label: h.label, kind: 'shift', start: h.start, end: h.end })} style={big(isOn('shift', h.start, h.end), i === 0 ? 'var(--teal)' : '#D7EFE8', i === 0 ? '#fff' : '#0A5E4D')}>
              {h.label}
              <span style={{ fontSize: 12, fontWeight: 500 }}>
                {h.start} to {h.end}
              </span>
            </button>
          ))}
          <button className="btn" disabled={busy} onClick={() => pick({ id: 'off', label: 'Day off', kind: 'off', start: '', end: '' })} style={big(isOn('off'), '#E4DED4', '#3A3F4B')}>
            Day off
          </button>
          <button className="btn" disabled={busy} onClick={() => pick({ id: 'leave', label: 'Leave', kind: 'leave', start: '', end: '' })} style={big(isOn('leave'), '#FDF3C7', '#7A5A00')}>
            Leave
          </button>
        </div>
        {other ? (
          <div className="stack" style={{ gap: 8, padding: 10, borderRadius: 14, background: 'var(--sand-2)' }}>
            <div className="row">
              <TimeField id="day-s" label="From" value={start} onChange={setStart} />
              <TimeField id="day-e" label="To" value={end} onChange={setEnd} />
            </div>
            <button className="btn btn-primary btn-block" disabled={busy} onClick={() => pick({ id: 'x', label: 'Shift', kind: 'shift', start, end })}>
              Save {start} to {end}
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            <button className="btn btn-soft" onClick={() => setOther(true)}>
              Other hours
            </button>
            <button className="btn btn-soft" disabled={busy || !sch} onClick={() => pick(null)}>
              Clear the day
            </button>
          </div>
        )}

        {others.length > 0 && (
          <div className="stack" style={{ gap: 6 }}>
            <span className="small" style={{ fontWeight: 700 }}>
              Events
            </span>
            {others.map((e) => (
              <div key={e.id} className="event-row">
                <span className="bar" style={{ background: EVENT_KINDS[e.kind].bar }} />
                <div className="grow">
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{e.title}</div>
                  <div className="small muted">
                    {e.start ? `${e.start}${e.end ? ` to ${e.end}` : ''}` : 'All day'}
                    {e.visibility === 'me' ? ' · Only me' : ''}
                  </div>
                </div>
                <button className="icon-btn plain" style={{ width: 36, height: 36 }} aria-label={`Delete ${e.title}`} onClick={() => deleteEvent(uid, e.id).catch((err) => toast(errorText(err)))}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
        <button className="btn btn-ghost btn-block" onClick={() => onAddEvent(iso)}>
          <Icon name="plus" size={16} /> Add an event on this day
        </button>
      </div>
    </Sheet>
  );
}

function SetWeekSheet({ open, uid, start, events, choices, lastSet, onClose }: { open: boolean; uid: string; start: Date; events: CalendarEvent[]; choices: Hours[]; lastSet: boolean; onClose: () => void }) {
  const { toast } = useApp();
  const days = weekDays(start);
  const fallback: Hours[] = choices.length ? choices : [{ start: '11:00', end: '20:00', label: 'Shift' }];
  const [hours, setHours] = useState<Hours>(fallback[0]);
  const [other, setOther] = useState(false);
  const [off, setOff] = useState<boolean[]>([true, false, false, false, false, false, true]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const sch = days.map((d) => events.find((e) => e.date === d && SCHEDULE_KINDS.includes(e.kind)));
    if (sch.some(Boolean)) {
      setOff(sch.map((e) => !!e && e.kind === 'off'));
      const firstShift = sch.find((e) => e?.kind === 'shift');
      setHours(firstShift ? { start: firstShift.start, end: firstShift.end, label: firstShift.title || 'Shift' } : fallback[0]);
    } else {
      setHours(fallback[0]);
    }
    setOther(false);
  }, [open, start.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!hours.start || !hours.end) return toast('Choose your hours');
    setBusy(true);
    try {
      const removeIds = scheduleOps(days, null, events).remove;
      await applyScheduleOps(uid, { remove: removeIds, add: weekPlan(start, hours, off) });
      toast('Week saved');
      onClose();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const copyLast = async () => {
    setBusy(true);
    try {
      await applyScheduleOps(uid, copyWeekOps(events, addDays(start, -7), start));
      toast('Last week copied');
      onClose();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const workDays = off.filter((o) => !o).length;
  return (
    <Sheet open={open} onClose={onClose} title="Set this week">
      <div className="stack">
        <div className="small muted" style={{ marginTop: -6 }}>
          Sun {shortDay(days[0])} to Sat {shortDay(days[6])}
        </div>
        <span className="small" style={{ fontWeight: 700 }}>
          1. My hours this week
        </span>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {fallback.map((h) => {
            const on = !other && h.start === hours.start && h.end === hours.end;
            return (
              <button key={`${h.start}-${h.end}`} className="chip" onClick={() => { setOther(false); setHours(h); }} style={{ height: 42, ...(on ? { background: 'var(--teal)', color: '#fff' } : { background: 'var(--sand-2)' }) }} aria-pressed={on}>
                {h.start} to {h.end}
              </button>
            );
          })}
          <button className="chip" onClick={() => setOther(true)} style={{ height: 42, ...(other ? { background: 'var(--teal)', color: '#fff' } : { background: 'var(--sand-2)' }) }} aria-pressed={other}>
            Other
          </button>
        </div>
        {other && (
          <div className="row">
            <TimeField id="wk-s" label="From" value={hours.start} onChange={(v) => setHours({ ...hours, start: v, label: 'Shift' })} />
            <TimeField id="wk-e" label="To" value={hours.end} onChange={(v) => setHours({ ...hours, end: v, label: 'Shift' })} />
          </div>
        )}
        <span className="small" style={{ fontWeight: 700 }}>
          2. Tap my days off
        </span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5 }}>
          {DOW.map((d, i) => (
            <button
              key={d}
              onClick={() => setOff(off.map((o, j) => (j === i ? !o : o)))}
              aria-pressed={off[i]}
              aria-label={`${d}: ${off[i] ? 'day off' : 'work'}`}
              style={{ height: 58, border: 0, borderRadius: 14, padding: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1, ...(off[i] ? { background: '#E4DED4', color: '#3A3F4B', boxShadow: 'inset 0 0 0 2px #3A3F4B' } : { background: '#D7EFE8', color: '#0A5E4D' }) }}
            >
              <span style={{ fontSize: 14, fontWeight: 700 }}>{d}</span>
              <span style={{ fontSize: 10, fontWeight: 700 }}>{off[i] ? 'OFF' : 'WORK'}</span>
            </button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: lastSet ? 'repeat(2, minmax(0, 1fr))' : '1fr', gap: 10 }}>
          {lastSet && (
            <button className="btn btn-soft" style={{ minHeight: 50, height: 'auto', whiteSpace: 'normal' }} onClick={copyLast} disabled={busy}>
              <Icon name="copy" size={17} /> Copy last week
            </button>
          )}
          <button className="btn btn-primary" style={{ minHeight: 50, height: 'auto', whiteSpace: 'normal' }} onClick={save} disabled={busy}>
            {busy ? <Bubbles size={28} a="#fff" b="#FDE7D3" /> : 'Save the week'}
          </button>
        </div>
        <span className="hint" style={{ textAlign: 'center' }}>
          {workDays} work day{workDays === 1 ? '' : 's'} and {7 - workDays} day{7 - workDays === 1 ? '' : 's'} off. For leave, tap the day after saving.
        </span>
      </div>
    </Sheet>
  );
}

const ADD_KINDS: EventKind[] = ['event', 'personal'];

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
              {EVENT_KINDS[k].label}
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
