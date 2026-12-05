import { useEffect, useState } from 'react';
import { useApp, useMe } from '../AppContext';
import { useAsk, usePrompt } from './Dialog';
import { Icon } from './Icon';
import { Bubbles } from './Loader';
import { DateSheet, TimeField } from './Pickers';
import { FieldLabel, Sheet } from './ui';
import {
  addReminder,
  addTask,
  deleteReminder,
  deleteTask,
  moveReminder,
  saveSpaceSettings,
  shiftStartOn,
  toggleTask,
  updateTask,
  watchReminder,
  watchTasks,
  type Reminder,
  type SpaceSettings,
  type Task,
} from '../data/space';
import { errorText } from '../data/util';
import { isoOf, parseIso } from '../lib/money';
import { addDaysIso, listColor, minutesOf, whenText, type RemindWhen, type Repeat } from '../lib/space';

export function Check({ on, onClick, label, color = 'var(--teal)' }: { on: boolean; onClick: () => void; label: string; color?: string }) {
  return (
    <button className={`task-check${on ? ' on' : ''}`} style={{ ['--cc' as string]: color }} onClick={onClick} aria-label={label} aria-pressed={on}>
      {on && <Icon name="check" size={14} stroke={3} />}
    </button>
  );
}

export function TaskRow({ task, today, overdue, onToggle, onOpen }: { task: Task; today: string; overdue?: boolean; onToggle: () => void; onOpen: () => void }) {
  const lc = listColor(task.list);
  return (
    <div className={`task-row${task.done ? ' done' : ''}`}>
      <Check on={task.done} onClick={onToggle} label={task.done ? `Mark ${task.title} as not done` : `Mark ${task.title} as done`} color={overdue ? 'var(--clay)' : 'var(--teal)'} />
      <button className="grow task-main" onClick={onOpen}>
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          <span style={{ color: overdue ? 'var(--clay)' : undefined, fontWeight: overdue ? 700 : 500 }}>{whenText(task, today)}</span>
          {task.repeat !== 'none' && <Icon name="rotate" size={12} />}
          {task.remind !== 'none' && <Icon name="bell" size={12} />}
          <span className="list-tag" style={{ background: lc.bg, color: lc.fg }}>
            {task.list}
          </span>
        </span>
      </button>
    </div>
  );
}

const REPEATS: { value: Repeat; label: string }[] = [
  { value: 'none', label: 'Never' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
];
const REMINDS: { value: RemindWhen; label: string }[] = [
  { value: 'none', label: 'No' },
  { value: 'at', label: 'At the time' },
  { value: '15', label: '15 min before' },
  { value: '60', label: '1 hour before' },
];

export function TaskSheet({ open, task, settings, defaultTitle = '', noteId = null, onClose }: { open: boolean; task: Task | null; settings: SpaceSettings; defaultTitle?: string; noteId?: string | null; onClose: () => void }) {
  const me = useMe();
  const { toast } = useApp();
  const ask = useAsk();
  const prompt = usePrompt();
  const today = isoOf(new Date());
  const [title, setTitle] = useState('');
  const [due, setDue] = useState<string | null>(today);
  const [time, setTime] = useState<string | null>(null);
  const [beforeShift, setBeforeShift] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>('none');
  const [remind, setRemind] = useState<RemindWhen>('none');
  const [list, setList] = useState('Personal');
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(task?.title ?? defaultTitle);
    setDue(task ? task.due : today);
    setTime(task?.time ?? null);
    setBeforeShift(task?.beforeShift ?? false);
    setRepeat(task?.repeat ?? 'none');
    setRemind(task?.remind ?? 'none');
    setList(task?.list ?? settings.lists[0] ?? 'Personal');
  }, [open, task, defaultTitle, today, settings.lists]);

  const tomorrow = addDaysIso(today, 1);
  const when = !due ? 'none' : beforeShift ? 'shift' : due === today ? 'today' : due === tomorrow ? 'tomorrow' : 'pick';

  const save = async () => {
    if (!title.trim()) return toast('Write what you need to do');
    setBusy(true);
    try {
      const shift = beforeShift || remind !== 'none' ? await shiftStartOn(me.uid, due).catch(() => null) : null;
      const input = { title, due, time, beforeShift, repeat, remind, list, noteId };
      if (task) await updateTask(me.uid, task.id, input, shift);
      else await addTask(me.uid, input, shift);
      if (beforeShift && due && !shift) toast('No shift found that day: it will remind you at 09:00');
      else toast(task ? 'Task saved' : 'Task added');
      onClose();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const newList = async () => {
    const name = await prompt('New list', 'Name of the list');
    const v = name?.trim().slice(0, 30);
    if (!v) return;
    if (settings.lists.includes(v)) return setList(v);
    await saveSpaceSettings(me.uid, { lists: [...settings.lists, v].slice(0, 12) }).catch((e) => toast(errorText(e)));
    setList(v);
  };

  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title={task ? 'Edit task' : 'New task'}>
      <div className="stack" style={{ gap: 12 }}>
        <input className="input" style={{ fontSize: 17, fontWeight: 600 }} placeholder="What do you need to do?" aria-label="Task" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus={!task} />
        <FieldLabel>WHEN</FieldLabel>
        <div className="chip-wrap">
          <button className={`chip${when === 'today' ? ' active' : ''}`} onClick={() => (setDue(today), setBeforeShift(false))}>
            Today
          </button>
          <button className={`chip${when === 'tomorrow' ? ' active' : ''}`} onClick={() => (setDue(tomorrow), setBeforeShift(false))}>
            Tomorrow
          </button>
          <button className={`chip${when === 'shift' ? ' active' : ''}`} onClick={() => (setDue(due ?? today), setBeforeShift(true))}>
            <Icon name="briefcase" size={15} /> Before my shift
          </button>
          <button className={`chip${when === 'pick' ? ' active' : ''}`} onClick={() => setPicking(true)}>
            <Icon name="calendar" size={15} /> {when === 'pick' && due ? parseIso(due).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Pick a day'}
          </button>
          <button className={`chip${when === 'none' ? ' active' : ''}`} onClick={() => (setDue(null), setBeforeShift(false))}>
            No date
          </button>
        </div>
        {due && !beforeShift && (
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <TimeField id="task-time" label="Time (optional)" value={time ?? ''} onChange={setTime} />
            {time && (
              <button className="icon-btn soft" aria-label="Remove the time" onClick={() => setTime(null)}>
                <Icon name="close" size={18} />
              </button>
            )}
          </div>
        )}
        {due && (
          <>
            <FieldLabel>REPEAT</FieldLabel>
            <div className="chip-wrap">
              {REPEATS.map((r) => (
                <button key={r.value} className={`chip${repeat === r.value ? ' active' : ''}`} onClick={() => setRepeat(r.value)}>
                  {r.label}
                </button>
              ))}
            </div>
            <FieldLabel>REMIND ME</FieldLabel>
            <div className="chip-wrap">
              {REMINDS.map((r) => (
                <button key={r.value} className={`chip${remind === r.value ? ' active' : ''}`} onClick={() => setRemind(r.value)}>
                  {r.label}
                </button>
              ))}
            </div>
          </>
        )}
        <FieldLabel>LIST</FieldLabel>
        <div className="chip-wrap">
          {settings.lists.map((l) => {
            const c = listColor(l);
            return (
              <button key={l} className="chip" style={list === l ? { background: c.fg, color: '#fff' } : { background: c.bg, color: c.fg }} onClick={() => setList(l)}>
                {l}
              </button>
            );
          })}
          <button className="chip" onClick={newList}>
            <Icon name="plus" size={15} /> New list
          </button>
        </div>
        <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={save}>
          {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : task ? 'Save task' : 'Add task'}
        </button>
        {task && (
          <button
            className="btn btn-danger btn-block"
            disabled={busy}
            onClick={async () => {
              if (!(await ask('Delete this task?', 'Delete'))) return;
              await deleteTask(me.uid, task.id).catch((e) => toast(errorText(e)));
              onClose();
            }}
          >
            Delete task
          </button>
        )}
      </div>
      <DateSheet open={picking} title="Pick a day" value={due} onClose={() => setPicking(false)} onPick={(v) => (setDue(v), setBeforeShift(false), setPicking(false))} />
    </Sheet>
  );
}

/** Ticks a task with friendly feedback. */
export function useTaskToggle() {
  const me = useMe();
  const { toast } = useApp();
  return async (t: Task) => {
    try {
      const r = await toggleTask(me.uid, t, null);
      if (r === 'next') toast('Done! It comes back on its next date.');
      else if (r === 'done') toast('Done!');
    } catch (e) {
      toast(errorText(e));
    }
  };
}

export function NewReminderSheet({ open, onClose, defaultText = '', link, refId, kind = 'manual' }: { open: boolean; onClose: () => void; defaultText?: string; link?: string; refId?: string; kind?: 'manual' | 'note' }) {
  const me = useMe();
  const { toast } = useApp();
  const today = isoOf(new Date());
  const [text, setText] = useState('');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('');
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setText(defaultText);
    setDate(today);
    const soon = new Date(Date.now() + 60 * 60000);
    setTime(`${String(soon.getHours()).padStart(2, '0')}:${soon.getMinutes() < 30 ? '30' : '00'}`.replace(/^(\d\d):00$/, (_, h) => `${String((Number(h) + 1) % 24).padStart(2, '0')}:00`));
  }, [open, defaultText, today]);

  const at = (() => {
    const d = parseIso(date);
    d.setHours(0, minutesOf(time || '09:00'), 0, 0);
    return d.getTime();
  })();

  const save = async () => {
    if (!text.trim()) return toast('Write what to remind you about');
    if (at < Date.now()) return toast('Pick a time in the future');
    setBusy(true);
    try {
      await addReminder(me.uid, { kind, text, at, link: link ?? '/space?tab=reminders', ref: refId ?? '' });
      toast(`Reminder set for ${new Date(at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`);
      onClose();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const tomorrow = addDaysIso(today, 1);
  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title="New reminder">
      <div className="stack" style={{ gap: 12 }}>
        <input className="input" style={{ fontSize: 17, fontWeight: 600 }} placeholder="Remind me to…" aria-label="Reminder" maxLength={140} value={text} onChange={(e) => setText(e.target.value)} />
        <FieldLabel>DAY</FieldLabel>
        <div className="chip-wrap">
          <button className={`chip${date === today ? ' active' : ''}`} onClick={() => setDate(today)}>
            Today
          </button>
          <button className={`chip${date === tomorrow ? ' active' : ''}`} onClick={() => setDate(tomorrow)}>
            Tomorrow
          </button>
          <button className={`chip${date !== today && date !== tomorrow ? ' active' : ''}`} onClick={() => setPicking(true)}>
            <Icon name="calendar" size={15} /> {date !== today && date !== tomorrow ? parseIso(date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Pick a day'}
          </button>
        </div>
        <TimeField id="rem-time" label="Time" value={time} onChange={setTime} />
        <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={save}>
          {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : 'Set reminder'}
        </button>
      </div>
      <DateSheet open={picking} title="Pick a day" value={date} min={today} onClose={() => setPicking(false)} onPick={(v) => (setDate(v), setPicking(false))} />
    </Sheet>
  );
}

/** Opened from a reminder notification: Done, Snooze 10 min or Tomorrow. */
export function ReminderActions({ id, onClose }: { id: string | null; onClose: () => void }) {
  const me = useMe();
  const { toast } = useApp();
  const [r, setR] = useState<Reminder | null | undefined>(undefined);
  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => {
    if (!id) return;
    setR(undefined);
    return watchReminder(id, setR);
  }, [id]);
  useEffect(() => (id ? watchTasks(me.uid, setTasks) : undefined), [id, me.uid]);

  if (!id) return null;
  const run = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast(done);
    } catch (e) {
      toast(errorText(e));
    }
    onClose();
  };
  const done = () =>
    run(async () => {
      if (r?.kind === 'task') {
        const t = tasks.find((x) => `task_${x.id}` === r.ref);
        if (t && !t.done) await toggleTask(me.uid, t, null);
      }
      if (r) await deleteReminder(r.id);
    }, 'Done!');
  const later = (kind: 'snooze' | 'tomorrow', label: string) =>
    run(async () => {
      if (!r) return;
      const day = 86_400_000;
      let at = Date.now() + 10 * 60_000;
      if (kind === 'tomorrow') {
        at = r.at > Date.now() ? r.at + day : r.at;
        while (at <= Date.now()) at += day;
      }
      await moveReminder(r.id, at);
    }, label);

  return (
    <Sheet open onClose={onClose} title="Reminder">
      {r === undefined ? (
        <div className="row" style={{ justifyContent: 'center', padding: 20 }}>
          <Bubbles size={40} />
        </div>
      ) : r === null ? (
        <p className="muted">This reminder was already handled.</p>
      ) : (
        <div className="stack">
          <div className="reminder-hero">
            <Icon name="bell" size={22} />
            <span className="grow">
              <b style={{ display: 'block', fontSize: 17 }}>{r.text}</b>
              <span className="small muted">{r.body || new Date(r.at).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>
            </span>
          </div>
          <button className="btn btn-primary btn-lg btn-block" onClick={done}>
            <Icon name="check" size={18} /> Done
          </button>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-soft grow" onClick={() => later('snooze', 'Snoozed for 10 minutes')}>
              Snooze 10 min
            </button>
            <button className="btn btn-soft grow" onClick={() => later('tomorrow', 'Moved to tomorrow')}>
              Tomorrow
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
