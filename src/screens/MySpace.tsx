import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { useAsk } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { ListSkeleton } from '../components/Loader';
import { Legend, MonthBars, TxnRow, TxnSheet } from '../components/MoneyBits';
import { NewReminderSheet, ReminderActions, TaskRow, TaskSheet, useTaskToggle } from '../components/SpaceBits';
import { Empty, Ring, Segmented, Toggle } from '../components/ui';
import { watchMoneySettings, watchTxns, type MoneySettings, type Txn } from '../data/money';
import { DEFAULT_SPACE, deleteReminder, saveSpaceSettings, watchNotes, watchReminders, watchSpaceSettings, watchTasks, type Note, type Reminder, type SpaceSettings, type Task } from '../data/space';
import { watchMyTrips, type Trip } from '../data/trips';
import { errorText } from '../data/util';
import { DEFAULT_CATS, ar, budgetState, goalPlan, isoOf, num } from '../lib/money';
import { groupTasks, untilText, weekEnd } from '../lib/space';
import { NewTripSheet, TripCard } from './Trips';

type Tab = 'notes' | 'todo' | 'reminders' | 'balance';
const TABS: { value: Tab; label: string }[] = [
  { value: 'notes', label: 'Notes' },
  { value: 'todo', label: 'To-do' },
  { value: 'reminders', label: 'Reminders' },
  { value: 'balance', label: 'Balance' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthKey = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, '0')}`;

export function MySpace() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.value === params.get('tab')) ? params.get('tab') : 'notes') as Tab;
  const sub = params.get('sub') === 'trips' ? 'trips' : 'money';
  const reminderId = params.get('r');
  const me = useMe();
  const [settings, setSettings] = useState<SpaceSettings>(DEFAULT_SPACE);
  const [newOpen, setNewOpen] = useState(false);
  useEffect(() => watchSpaceSettings(me.uid, setSettings), [me.uid]);

  const go = (t: Tab, extra: Record<string, string> = {}) => setParams({ tab: t, ...extra }, { replace: true });
  const addLabel = tab === 'notes' ? 'Note' : tab === 'todo' ? 'Task' : tab === 'reminders' ? 'Reminder' : sub === 'trips' ? 'New trip' : 'Add';
  const nav = useNavigate();

  return (
    <main className="screen">
      <header className="topbar">
        <h1>My space</h1>
        <button className="btn btn-primary add-btn" onClick={() => (tab === 'notes' ? nav('/space/note/new') : setNewOpen(true))}>
          <Icon name="plus" size={18} stroke={2.6} /> {addLabel}
        </button>
      </header>
      <div className="pad stack" style={{ gap: 12 }}>
        <Segmented label="My space" small value={tab} onChange={(t) => go(t)} options={TABS} />
        {tab === 'notes' && <NotesTab />}
        {tab === 'todo' && <TodoTab settings={settings} adding={newOpen} onAdded={() => setNewOpen(false)} />}
        {tab === 'reminders' && <RemindersTab settings={settings} adding={newOpen} onAdded={() => setNewOpen(false)} />}
        {tab === 'balance' && (
          <>
            <div className="sub-tabs" role="tablist" aria-label="Balance">
              <button role="tab" aria-selected={sub === 'money'} className={sub === 'money' ? 'on' : ''} onClick={() => go('balance')}>
                My money
              </button>
              <button role="tab" aria-selected={sub === 'trips'} className={sub === 'trips' ? 'on' : ''} onClick={() => go('balance', { sub: 'trips' })}>
                Group trips
              </button>
            </div>
            {sub === 'money' ? <MoneyTab adding={newOpen} onAdded={() => setNewOpen(false)} /> : <TripsTab adding={newOpen} onAdded={() => setNewOpen(false)} />}
          </>
        )}
      </div>
      <ReminderActions id={reminderId} onClose={() => setParams({ tab }, { replace: true })} />
    </main>
  );
}

/* Notes */

function NoteCard({ n, me, names }: { n: Note; me: string; names: (u: string) => string }) {
  const shared = n.ownerId !== me;
  const others = n.members.filter((u) => u !== n.ownerId);
  const shareText = n.groups.length ? n.groups.map((g) => g.name).join(', ') : others.slice(0, 2).map(names).join(', ') + (others.length > 2 ? ` +${others.length - 2}` : '');
  return (
    <Link to={`/space/note/${n.id}`} className="note-card" style={{ background: n.color }}>
      {n.pinnedBy.includes(me) && <Icon name="flag" size={14} className="note-pin" />}
      {n.title && <b className="note-title">{n.title}</b>}
      {n.text && <span className="note-text">{n.text}</span>}
      {n.checklist.slice(0, 5).map((c) => (
        <span key={c.id} className={`note-check${c.done ? ' done' : ''}`}>
          <i />
          {c.text}
        </span>
      ))}
      {n.photos[0] && <img src={n.photos[0].url} alt="" className="note-photo" loading="lazy" />}
      {shared ? (
        <span className="note-share">
          <Icon name="user" size={12} /> From {names(n.ownerId)}
        </span>
      ) : others.length > 0 ? (
        <span className="note-share">
          <Icon name="users" size={12} /> Shared with {shareText}
        </span>
      ) : null}
    </Link>
  );
}

function NotesTab() {
  const me = useMe();
  const { memberById } = useApp();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => watchNotes(me.uid, setNotes, (e) => setError(errorText(e))), [me.uid]);
  const names = (u: string) => (u === me.uid ? 'you' : memberById(u)?.preferredName ?? 'someone');
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = (notes ?? []).filter((n) => !t || `${n.title} ${n.text} ${n.checklist.map((c) => c.text).join(' ')}`.toLowerCase().includes(t));
    return [...list].sort((a, b) => Number(b.pinnedBy.includes(me.uid)) - Number(a.pinnedBy.includes(me.uid)));
  }, [notes, q, me.uid]);

  if (error) return <Empty title="Could not load your notes">{error}</Empty>;
  if (!notes) return <ListSkeleton rows={3} />;
  return (
    <>
      {notes.length > 3 && (
        <label className="search-box">
          <Icon name="search" size={18} />
          <input placeholder="Search my notes" aria-label="Search my notes" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      )}
      {notes.length === 0 ? (
        <Empty title="No notes yet">
          Write down handovers, processes, lunch orders or ideas. Share a note with a colleague or a whole group.
          <Link to="/space/note/new" className="btn btn-primary" style={{ marginTop: 6 }}>
            <Icon name="plus" size={18} /> Write a note
          </Link>
        </Empty>
      ) : shown.length === 0 ? (
        <Empty title="Nothing matches">Try another word.</Empty>
      ) : (
        <div className="note-grid">
          {shown.map((n) => (
            <NoteCard key={n.id} n={n} me={me.uid} names={names} />
          ))}
        </div>
      )}
    </>
  );
}

/* To-do */

function TodoTab({ settings, adding, onAdded }: { settings: SpaceSettings; adding: boolean; onAdded: () => void }) {
  const me = useMe();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [filter, setFilter] = useState<'all' | 'today' | 'week' | 'done'>('all');
  const [editing, setEditing] = useState<Task | null>(null);
  const toggle = useTaskToggle();
  const today = isoOf(new Date());
  useEffect(() => watchTasks(me.uid, setTasks, () => setTasks([])), [me.uid]);
  const g = useMemo(() => groupTasks(tasks ?? [], today), [tasks, today]);
  const end = weekEnd(today);

  if (!tasks) return <ListSkeleton rows={4} />;
  const section = (title: string, list: Task[], tone?: string, overdue?: boolean) =>
    list.length > 0 && (
      <section className="stack" style={{ gap: 6 }}>
        <span className="section-label" style={{ margin: '6px 4px 0', color: tone }}>
          {title} · {list.length}
        </span>
        <div className="card" style={{ padding: '2px 12px' }}>
          {list.map((t) => (
            <TaskRow key={t.id} task={t} today={today} overdue={overdue} onToggle={() => toggle(t)} onOpen={() => setEditing(t)} />
          ))}
        </div>
      </section>
    );
  const upcoming = filter === 'week' ? g.upcoming.filter((t) => (t.due ?? '') <= end) : g.upcoming;

  return (
    <>
      <div className="chips" style={{ padding: '0 0 2px', margin: '0 -2px' }} role="tablist" aria-label="Filter tasks">
        {(
          [
            ['all', 'All'],
            ['today', `Today${g.today.length ? ` · ${g.today.length}` : ''}`],
            ['week', 'This week'],
            ['done', 'Done'],
          ] as const
        ).map(([v, l]) => (
          <button key={v} role="tab" aria-selected={filter === v} className={`chip${filter === v ? ' active' : ''}`} onClick={() => setFilter(v)}>
            {l}
          </button>
        ))}
      </div>
      {tasks.length === 0 && (
        <Empty title="Nothing to do yet">
          Add tasks with a day, a time or "before my shift". Tasks with a date also show in My week.
        </Empty>
      )}
      {filter === 'done' ? (
        g.done.length ? section('Done', g.done.slice(0, 60)) : tasks.length > 0 && <Empty title="Nothing done yet">Tick a task to see it here.</Empty>
      ) : (
        <>
          {section('Overdue', g.overdue, 'var(--clay)', true)}
          {section('Today', g.today)}
          {filter !== 'today' && section(filter === 'week' ? 'Later this week' : 'Upcoming', upcoming)}
          {filter === 'all' && section('No date', g.someday)}
          {filter === 'today' && g.today.length === 0 && g.overdue.length === 0 && tasks.length > 0 && <Empty title="Nothing for today">Enjoy your day!</Empty>}
        </>
      )}
      <TaskSheet open={adding || !!editing} task={editing} settings={settings} onClose={() => (setEditing(null), onAdded())} />
    </>
  );
}

/* Reminders */

function RemindersTab({ settings, adding, onAdded }: { settings: SpaceSettings; adding: boolean; onAdded: () => void }) {
  const me = useMe();
  const { toast } = useApp();
  const ask = useAsk();
  const [list, setList] = useState<Reminder[] | null>(null);
  useEffect(() => watchReminders(me.uid, setList, () => setList([])), [me.uid]);
  const save = (s: Partial<SpaceSettings>) => saveSpaceSettings(me.uid, s).catch((e) => toast(errorText(e)));
  const now = Date.now();
  const fmt = (at: number) => {
    const d = new Date(at);
    const today = isoOf(new Date());
    const day = isoOf(d) === today ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    return `${day} · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  };
  return (
    <>
      <section className="card stack" style={{ gap: 4 }}>
        <span className="section-label" style={{ margin: '0 0 6px' }}>
          Automatic, from My week
        </span>
        <div className="setting-row">
          <span className="grow">
            <b>Before my shift</b>
            <span className="small muted" style={{ display: 'block' }}>
              A notification before each shift starts
            </span>
          </span>
          <Toggle on={settings.shiftBefore} onChange={(v) => save({ shiftBefore: v })} label="Remind me before my shift" />
        </div>
        {settings.shiftBefore && (
          <div className="chip-wrap" style={{ padding: '0 0 6px 0' }}>
            {[15, 30, 60].map((m) => (
              <button key={m} className={`chip${settings.shiftBeforeMin === m ? ' active' : ''}`} onClick={() => save({ shiftBeforeMin: m })}>
                {m === 60 ? '1 hour' : `${m} min`} before
              </button>
            ))}
          </div>
        )}
        <div className="setting-row">
          <span className="grow">
            <b>Tomorrow's shift, every evening</b>
            <span className="small muted" style={{ display: 'block' }}>
              So you know your hours before you sleep
            </span>
          </span>
          <Toggle on={settings.evening} onChange={(v) => save({ evening: v })} label="Tomorrow's shift every evening" />
        </div>
        {settings.evening && (
          <div className="chip-wrap">
            {['19:00', '20:00', '21:00', '22:00'].map((t) => (
              <button key={t} className={`chip${settings.eveningAt === t ? ' active' : ''}`} onClick={() => save({ eveningAt: t })}>
                at {t}
              </button>
            ))}
          </div>
        )}
      </section>
      <span className="section-label" style={{ margin: '6px 4px 0' }}>
        Coming up
      </span>
      {!list ? (
        <ListSkeleton rows={3} />
      ) : list.length === 0 ? (
        <Empty title="No reminder coming up">Add one, or give a task a reminder. They ring even when Memoo is closed.</Empty>
      ) : (
        <div className="card" style={{ padding: '2px 12px' }}>
          {list.map((r) => (
            <div key={r.id} className="reminder-row">
              <span className={`rem-icon ${r.kind}`}>
                <Icon name={r.kind === 'shift' || r.kind === 'evening' ? 'briefcase' : r.kind === 'task' ? 'check' : r.kind === 'note' ? 'edit' : 'bell'} size={17} />
              </span>
              <span className="grow" style={{ minWidth: 0 }}>
                <b className="ellipsis" style={{ display: 'block', fontSize: 14 }}>
                  {r.text}
                </b>
                <span className="small muted">
                  {fmt(r.at)}
                  {r.at - now < 6 * 3600_000 ? ` · in ${untilText(r.at - now)}` : ''}
                </span>
              </span>
              {r.kind !== 'shift' && r.kind !== 'evening' && (
                <button className="icon-btn soft" aria-label={`Delete reminder ${r.text}`} onClick={async () => (await ask('Delete this reminder?', 'Delete')) && deleteReminder(r.id).catch((e) => toast(errorText(e)))}>
                  <Icon name="trash" size={17} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <NewReminderSheet open={adding} onClose={onAdded} />
    </>
  );
}

/* My money */

export function useMoney(uid: string) {
  const [settings, setSettings] = useState<MoneySettings>({ cats: DEFAULT_CATS, goals: {} });
  useEffect(() => watchMoneySettings(uid, setSettings), [uid]);
  return settings;
}

function MoneyTab({ adding, onAdded }: { adding: boolean; onAdded: () => void }) {
  const me = useMe();
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [txns, setTxns] = useState<Txn[] | null>(null);
  const [editing, setEditing] = useState<Txn | null>(null);
  const [all, setAll] = useState(false);
  const settings = useMoney(me.uid);
  const cur = monthKey(ym.y, ym.m);
  const first = new Date(ym.y, ym.m - 5, 1);
  const from = monthKey(first.getFullYear(), first.getMonth());
  const yearFrom = `${now.getFullYear()}-01`;
  const queryFrom = from < yearFrom ? from : yearFrom;
  const queryTo = cur > monthKey(now.getFullYear(), now.getMonth()) ? cur : monthKey(now.getFullYear(), now.getMonth());
  useEffect(() => {
    setTxns(null);
    return watchTxns(me.uid, queryFrom, queryTo, setTxns, () => setTxns([]));
  }, [me.uid, queryFrom, queryTo]);

  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(ym.y, ym.m - 5 + i, 1);
    return { key: monthKey(d.getFullYear(), d.getMonth()), label: MONTHS[d.getMonth()] };
  });
  const sum = (key: string, type: 'in' | 'out') => (txns ?? []).filter((t) => t.month === key && t.type === type).reduce((s, t) => s + t.amount, 0);
  const income = sum(cur, 'in');
  const spent = sum(cur, 'out');
  const leftNow = income - spent;
  const year = now.getFullYear();
  const savedYear = (txns ?? []).filter((t) => t.month.startsWith(`${year}-`)).reduce((s, t) => s + (t.type === 'in' ? t.amount : -t.amount), 0);
  const goal = settings.goals[String(year)] ?? 0;
  const plan = goalPlan(goal, Math.max(0, savedYear), now);
  const monthTx = (txns ?? []).filter((t) => t.month === cur);
  const warnings = settings.cats
    .filter((c) => c.type === 'out' && c.limit > 0)
    .map((c) => ({ c, spent: monthTx.filter((t) => t.type === 'out' && t.cat === c.id).reduce((s, t) => s + t.amount, 0) }))
    .filter((x) => ['near', 'over'].includes(budgetState(x.spent, x.c.limit)));
  const shift = (d: number) => {
    const n = new Date(ym.y, ym.m + d, 1);
    setYm({ y: n.getFullYear(), m: n.getMonth() });
    setAll(false);
  };
  const isFuture = cur > monthKey(now.getFullYear(), now.getMonth());

  return (
    <>
      <div className="month-switch">
        <button className="icon-btn plain" aria-label="Previous month" onClick={() => shift(-1)}>
          <Icon name="back" size={20} />
        </button>
        <b>{new Date(ym.y, ym.m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b>
        <button className="icon-btn plain" aria-label="Next month" onClick={() => shift(1)} disabled={isFuture}>
          <Icon name="chevron" size={20} />
        </button>
      </div>
      {!txns ? (
        <ListSkeleton rows={3} />
      ) : (
        <>
          <div className="money-hero">
            <span className="small" style={{ color: '#B9BDC8' }}>
              {leftNow >= 0 ? 'Left this month' : 'Over this month'}
            </span>
            <span className="money-big" style={{ color: leftNow < 0 ? '#F7A77F' : undefined }}>
              {leftNow < 0 ? '-' : ''}
              {num(leftNow)} <small>Ar</small>
            </span>
            <div className="money-split">
              <span>
                <small style={{ color: '#7FD8C2' }}>Income</small>
                <b>{ar(income)}</b>
              </span>
              <span>
                <small style={{ color: '#F7A77F' }}>Spent</small>
                <b>{ar(spent)}</b>
              </span>
            </div>
          </div>

          <Link to="/space/goal" className="card row link-card">
            <Ring pct={plan.pct} size={56} width={7}>
              <b style={{ fontSize: 13 }}>{goal ? `${plan.pct}%` : '+'}</b>
            </Ring>
            <span className="grow" style={{ minWidth: 0 }}>
              <b style={{ display: 'block', fontSize: 14 }}>{goal ? `${year} goal: ${ar(goal)}` : `Set a savings goal for ${year}`}</b>
              <span className="small muted">{goal ? `${ar(Math.max(0, savedYear))} saved · ${ar(plan.left)} to go` : 'See your progress all year'}</span>
            </span>
            <Icon name="chevron" size={18} style={{ color: 'var(--faint)' }} />
          </Link>

          {warnings.length > 0 && (
            <Link to="/space/categories" className="card warn-card">
              <Icon name="info" size={18} />
              <span className="grow small">
                {warnings
                  .slice(0, 2)
                  .map((w) => (w.spent > w.c.limit ? `${w.c.name}: over by ${ar(w.spent - w.c.limit)}` : `${w.c.name}: ${ar(w.c.limit - w.spent)} left`))
                  .join(' · ')}
              </span>
            </Link>
          )}

          <Link to="/space/charts" className="card link-card stack" style={{ gap: 6 }}>
            <span className="row" style={{ justifyContent: 'space-between' }}>
              <b style={{ fontSize: 15 }}>Last 6 months</b>
              <Legend />
            </span>
            <MonthBars data={months.map((m) => [sum(m.key, 'in'), sum(m.key, 'out')])} labels={months.map((m) => m.label)} highlight={5} />
          </Link>

          <div className="quick-links">
            <Link to="/space/charts" className="chip">
              <Icon name="star" size={15} /> Charts
            </Link>
            <Link to="/space/categories" className="chip">
              <Icon name="bag" size={15} /> Categories
            </Link>
            <Link to="/space/recurring" className="chip">
              <Icon name="rotate" size={15} /> Recurring
            </Link>
          </div>

          <section className="card" style={{ padding: '12px 14px 4px' }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <b style={{ fontSize: 15 }}>{all ? 'This month' : 'Recent'}</b>
              {monthTx.length > 4 && (
                <button className="link-btn" onClick={() => setAll(!all)}>
                  {all ? 'Show less' : `See all ${monthTx.length}`}
                </button>
              )}
            </div>
            {monthTx.length === 0 ? (
              <p className="small muted" style={{ margin: '10px 0 12px' }}>
                Nothing this month yet. Tap Add to log your first expense or income.
              </p>
            ) : (
              (all ? monthTx : monthTx.slice(0, 4)).map((t) => <TxnRow key={t.id} t={t} cats={settings.cats} onOpen={() => setEditing(t)} />)
            )}
          </section>
          <p className="small muted" style={{ textAlign: 'center', margin: '0 0 4px' }}>
            <Icon name="shield" size={13} style={{ verticalAlign: '-2px' }} /> Only you can see your money. No admin, Sup or Manager can.
          </p>
        </>
      )}
      <TxnSheet open={adding || !!editing} cats={settings.cats} txn={editing} onClose={() => (setEditing(null), onAdded())} />
    </>
  );
}

/* Trips */

function TripsTab({ adding, onAdded }: { adding: boolean; onAdded: () => void }) {
  const me = useMe();
  const [trips, setTrips] = useState<Trip[] | null>(null);
  useEffect(() => watchMyTrips(me.uid, setTrips, () => setTrips([])), [me.uid]);
  const open = (trips ?? []).filter((t) => t.status === 'open');
  const past = (trips ?? []).filter((t) => t.status === 'closed');
  return (
    <>
      {!trips ? (
        <ListSkeleton rows={2} />
      ) : trips.length === 0 ? (
        <Empty title="No group trip yet">
          A weekend away, a birthday collection or a team lunch: everyone pays their share, the spending is logged, and Memoo works out who gets what back.
        </Empty>
      ) : (
        <>
          {open.length > 0 && (
            <span className="section-label" style={{ margin: '4px 4px 0' }}>
              Now
            </span>
          )}
          {open.map((t) => (
            <TripCard key={t.id} trip={t} />
          ))}
          {past.length > 0 && (
            <span className="section-label" style={{ margin: '8px 4px 0' }}>
              Past
            </span>
          )}
          {past.map((t) => (
            <TripCard key={t.id} trip={t} />
          ))}
        </>
      )}
      <NewTripSheet open={adding} onClose={onAdded} />
    </>
  );
}

