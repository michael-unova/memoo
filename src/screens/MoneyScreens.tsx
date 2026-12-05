import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useApp, useMe } from '../AppContext';
import { useAsk } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { Bubbles, ListSkeleton } from '../components/Loader';
import { CatIcon, Donut, Keypad, MonthBars, TxnRow, TxnSheet, catOf } from '../components/MoneyBits';
import { DateSheet } from '../components/Pickers';
import { BackButton, Bar, Empty, FieldLabel, Ring, Segmented, Sheet, Toggle } from '../components/ui';
import { addRecurring, deleteRecurring, saveCats, saveGoal, setRecurringActive, updateRecurring, watchRecurring, watchTxns, type Recurring, type Txn } from '../data/money';
import { errorText } from '../data/util';
import { CAT_COLORS, CAT_ICONS, ar, budgetState, freqText, goalPlan, isoOf, monthlyValue, num, parseIso, typeAmount, type Freq, type MoneyCat, type MoneyType } from '../lib/money';
import { monthKey, useMoney } from './MySpace';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function Screen({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <main className="screen no-nav">
      <header className="topbar">
        <BackButton to="/space?tab=balance" />
        <h1>{title}</h1>
        {right}
      </header>
      <div className="pad stack" style={{ gap: 12 }}>
        {children}
      </div>
    </main>
  );
}

/* Charts */

export function MoneyCharts() {
  const me = useMe();
  const settings = useMoney(me.uid);
  const now = new Date();
  const year = now.getFullYear();
  const [range, setRange] = useState<'month' | 'year'>('month');
  const [txns, setTxns] = useState<Txn[] | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  useEffect(() => watchTxns(me.uid, `${year}-01`, `${year}-12`, setTxns, () => setTxns([])), [me.uid, year]);
  const cur = monthKey(year, now.getMonth());
  const shown = (txns ?? []).filter((t) => (range === 'month' ? t.month === cur : true));
  const spent = shown.filter((t) => t.type === 'out');
  const total = spent.reduce((s, t) => s + t.amount, 0);
  const parts = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of spent) map.set(t.cat, (map.get(t.cat) ?? 0) + t.amount);
    return [...map.entries()].map(([id, value]) => ({ cat: catOf(settings.cats, id), value })).sort((a, b) => b.value - a.value);
  }, [spent, settings.cats]);
  const saved = Array.from({ length: now.getMonth() + 1 }, (_, m) => {
    const k = monthKey(year, m);
    const list = (txns ?? []).filter((t) => t.month === k);
    return list.reduce((s, t) => s + (t.type === 'in' ? t.amount : -t.amount), 0);
  });
  const last6 = saved.slice(-6);
  const labels6 = MONTHS.slice(Math.max(0, now.getMonth() - 5), now.getMonth() + 1);
  const best = Math.max(...saved);
  const bestM = saved.indexOf(best);

  return (
    <Screen title="Charts">
      <Segmented label="Period" value={range} onChange={setRange} options={[{ value: 'month', label: 'This month' }, { value: 'year', label: `${year}` }]} />
      {!txns ? (
        <ListSkeleton rows={3} />
      ) : (
        <>
          <section className="card stack" style={{ gap: 8 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <b>Where my money went</b>
              <span className="small muted">{range === 'month' ? now.toLocaleDateString('en-GB', { month: 'long' }) : year}</span>
            </div>
            {total === 0 ? (
              <p className="small muted">No spending yet {range === 'month' ? 'this month' : 'this year'}.</p>
            ) : (
              <>
                <div className="row" style={{ justifyContent: 'center', padding: '6px 0' }}>
                  <Donut parts={parts.map((p) => ({ value: p.value, color: p.cat.color }))}>
                    <span className="small muted">Spent</span>
                    <b style={{ fontFamily: 'var(--display)', fontSize: 22 }}>{num(total)}</b>
                    <span className="small muted">Ar</span>
                  </Donut>
                </div>
                {parts.map((p) => (
                  <button key={p.cat.id} className="legend-row" onClick={() => setOpened(opened === p.cat.id ? null : p.cat.id)} aria-expanded={opened === p.cat.id}>
                    <i style={{ background: p.cat.color }} />
                    <span className="grow" style={{ textAlign: 'left' }}>
                      {p.cat.name}
                    </span>
                    <span className="small muted" style={{ width: 40, textAlign: 'right' }}>
                      {Math.round((p.value / total) * 100)}%
                    </span>
                    <b style={{ width: 104, textAlign: 'right' }}>{ar(p.value)}</b>
                  </button>
                ))}
                {opened && (
                  <div className="stack" style={{ gap: 0, borderTop: '1px solid var(--line)' }}>
                    {spent
                      .filter((t) => t.cat === opened)
                      .slice(0, 20)
                      .map((t) => (
                        <TxnRow key={t.id} t={t} cats={settings.cats} />
                      ))}
                  </div>
                )}
              </>
            )}
          </section>
          <section className="card stack" style={{ gap: 6 }}>
            <b>Saved each month</b>
            <MonthBars data={last6.map((v) => [Math.max(0, v), 0])} labels={labels6} highlight={last6.length - 1} single={{}} />
            {best > 0 && (
              <span className="small muted">
                Best month: {MONTHS[bestM]}, {ar(best)} saved{bestM === now.getMonth() ? ' so far' : ''}.
              </span>
            )}
          </section>
        </>
      )}
    </Screen>
  );
}

/* Categories and budgets */

export function MoneyCategories() {
  const me = useMe();
  const { toast } = useApp();
  const settings = useMoney(me.uid);
  const now = new Date();
  const cur = monthKey(now.getFullYear(), now.getMonth());
  const [type, setType] = useState<MoneyType>('out');
  const [txns, setTxns] = useState<Txn[]>([]);
  const [editing, setEditing] = useState<MoneyCat | 'new' | null>(null);
  useEffect(() => watchTxns(me.uid, cur, cur, setTxns, () => setTxns([])), [me.uid, cur]);
  const list = settings.cats.filter((c) => c.type === type);
  const spentOf = (id: string) => txns.filter((t) => t.cat === id && t.type === type).reduce((s, t) => s + t.amount, 0);

  const save = async (c: MoneyCat, remove = false) => {
    const next = remove ? settings.cats.filter((x) => x.id !== c.id) : settings.cats.some((x) => x.id === c.id) ? settings.cats.map((x) => (x.id === c.id ? c : x)) : [...settings.cats, c];
    await saveCats(me.uid, next).catch((e) => toast(errorText(e)));
    setEditing(null);
  };

  return (
    <Screen
      title="Categories"
      right={
        <button className="btn btn-primary add-btn" onClick={() => setEditing('new')}>
          <Icon name="plus" size={18} stroke={2.6} /> New
        </button>
      }
    >
      <Segmented label="Type" value={type} onChange={setType} options={[{ value: 'out', label: 'Spending' }, { value: 'in', label: 'Income' }]} />
      <span className="small muted">{type === 'out' ? `${now.toLocaleDateString('en-GB', { month: 'long' })} budgets. Tap a category to set a monthly limit, or change its name and colour.` : 'Where your money comes from this month.'}</span>
      <div className="card" style={{ padding: '2px 14px' }}>
        {list.map((c) => {
          const spent = spentOf(c.id);
          const st = budgetState(spent, c.limit);
          const color = st === 'over' ? 'var(--red)' : st === 'near' ? 'var(--orange-bright)' : 'var(--teal)';
          return (
            <button key={c.id} className="cat-row" onClick={() => setEditing(c)}>
              <CatIcon cat={c} />
              <span className="grow stack" style={{ gap: 5, minWidth: 0 }}>
                <span className="row" style={{ justifyContent: 'space-between' }}>
                  <b className="ellipsis">{c.name}</b>
                  <b style={{ fontSize: 13 }}>{ar(spent)}</b>
                </span>
                {c.limit > 0 && <Bar pct={(spent / c.limit) * 100} color={color} />}
                <span className="small" style={{ color: st === 'over' ? 'var(--red)' : st === 'full' ? 'var(--teal-dark)' : 'var(--muted)', fontWeight: st === 'over' || st === 'full' ? 700 : 400 }}>
                  {c.limit === 0 ? (type === 'out' ? 'No monthly limit' : `${txns.filter((t) => t.cat === c.id).length} this month`) : st === 'over' ? `Over by ${ar(spent - c.limit)}` : st === 'full' ? 'Limit reached exactly' : `${ar(c.limit - spent)} left of ${ar(c.limit)}`}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <CategorySheet cat={editing} type={type} onClose={() => setEditing(null)} onSave={save} canDelete={settings.cats.filter((c) => c.type === type).length > 1} />
    </Screen>
  );
}

function CategorySheet({ cat, type, onClose, onSave, canDelete }: { cat: MoneyCat | 'new' | null; type: MoneyType; onClose: () => void; onSave: (c: MoneyCat, remove?: boolean) => Promise<void>; canDelete: boolean }) {
  const ask = useAsk();
  const [name, setName] = useState('');
  const [color, setColor] = useState(CAT_COLORS[0]);
  const [icon, setIcon] = useState('dots');
  const [limit, setLimit] = useState('');
  const [busy, setBusy] = useState(false);
  const isNew = cat === 'new';
  useEffect(() => {
    if (!cat) return;
    if (cat === 'new') {
      setName('');
      setColor(CAT_COLORS[Math.floor(Math.random() * CAT_COLORS.length)]);
      setIcon(type === 'in' ? 'cash' : 'bag');
      setLimit('');
    } else {
      setName(cat.name);
      setColor(cat.color);
      setIcon(cat.icon);
      setLimit(cat.limit ? String(cat.limit) : '');
    }
  }, [cat, type]);
  if (!cat) return null;
  const c: MoneyCat = { id: isNew ? `c${Date.now().toString(36)}` : cat.id, name: name.trim() || 'Category', type: isNew ? type : cat.type, color, icon, limit: Number(limit) || 0 };
  const run = async (remove = false) => {
    setBusy(true);
    await onSave(c, remove);
    setBusy(false);
  };
  return (
    <Sheet open onClose={() => !busy && onClose()} title={isNew ? 'New category' : 'Edit category'}>
      <div className="stack" style={{ gap: 12 }}>
        <div className="row">
          <CatIcon cat={{ color, icon }} size={48} />
          <input className="input grow" placeholder="Name" aria-label="Name" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <FieldLabel>COLOUR</FieldLabel>
        <div className="swatches">
          {CAT_COLORS.map((x) => (
            <button key={x} className={`swatch${color === x ? ' on' : ''}`} style={{ background: x }} aria-label={`Colour ${x}`} onClick={() => setColor(x)} />
          ))}
        </div>
        <FieldLabel>ICON</FieldLabel>
        <div className="icon-grid">
          {Object.keys(CAT_ICONS).map((k) => (
            <button key={k} className={`icon-pick${icon === k ? ' on' : ''}`} aria-label={`Icon ${k}`} onClick={() => setIcon(k)}>
              <CatIcon cat={{ icon: k, color: icon === k ? color : '#8A8E99' }} size={40} />
            </button>
          ))}
        </div>
        {c.type === 'out' && (
          <>
            <FieldLabel>MONTHLY LIMIT (OPTIONAL)</FieldLabel>
            <input className="input" inputMode="numeric" placeholder="No limit" aria-label="Monthly limit in Ariary" value={limit ? num(Number(limit)) : ''} onChange={(e) => setLimit(e.target.value.replace(/\D/g, '').slice(0, 10))} />
          </>
        )}
        <button className="btn btn-primary btn-lg btn-block" disabled={busy || !name.trim()} onClick={() => run()}>
          {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : 'Save'}
        </button>
        {!isNew && canDelete && (
          <button className="btn btn-danger btn-block" disabled={busy} onClick={async () => (await ask('Delete this category?', 'Delete', 'Entries already in it keep their amount and show as Other.')) && run(true)}>
            Delete category
          </button>
        )}
      </div>
    </Sheet>
  );
}

/* Recurring */

export function MoneyRecurring() {
  const me = useMe();
  const { toast } = useApp();
  const settings = useMoney(me.uid);
  const [list, setList] = useState<Recurring[] | null>(null);
  const [editing, setEditing] = useState<Recurring | 'new' | null>(null);
  useEffect(() => watchRecurring(me.uid, setList, () => setList([])), [me.uid]);
  const today = isoOf(new Date());
  const monthIn = (list ?? []).filter((r) => r.type === 'in' && r.active).reduce((s, r) => s + monthlyValue(r.amount, r.freq), 0);
  const monthOut = (list ?? []).filter((r) => r.type === 'out' && r.active).reduce((s, r) => s + monthlyValue(r.amount, r.freq), 0);
  const row = (r: Recurring) => {
    const c = catOf(settings.cats, r.cat);
    const nextText = !r.active ? 'Paused' : r.lastAdded === today ? 'Added today' : r.next ? `Next: ${r.next === today ? 'today' : parseIso(r.next).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : 'Finished';
    return (
      <div key={r.id} className={`rec-row${r.active ? '' : ' paused'}`}>
        <button className="grow row" style={{ gap: 12, border: 0, background: 'none', padding: 0, textAlign: 'left', color: 'inherit', minWidth: 0 }} onClick={() => setEditing(r)}>
          <CatIcon cat={c} />
          <span className="grow" style={{ minWidth: 0 }}>
            <b className="ellipsis" style={{ display: 'block', fontSize: 14 }}>
              {r.name}
            </b>
            <span className="small muted ellipsis" style={{ display: 'block' }}>
              <Icon name="rotate" size={11} /> {freqText(r)}
            </span>
            <span className="small" style={{ color: 'var(--teal-dark)', fontWeight: 600 }}>
              {nextText}
            </span>
          </span>
        </button>
        <span className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
          <b className={r.type === 'in' ? 'money-in' : ''} style={{ fontSize: 14 }}>
            {ar(r.amount, r.type === 'in' ? '+' : '-')}
          </b>
          <Toggle on={r.active} onChange={(v) => setRecurringActive(me.uid, r, v, today).catch((e) => toast(errorText(e)))} label={`${r.active ? 'Pause' : 'Resume'} ${r.name}`} />
        </span>
      </div>
    );
  };
  const ins = (list ?? []).filter((r) => r.type === 'in');
  const outs = (list ?? []).filter((r) => r.type === 'out');
  return (
    <Screen
      title="Recurring"
      right={
        <button className="btn btn-primary add-btn" onClick={() => setEditing('new')}>
          <Icon name="plus" size={18} stroke={2.6} /> New
        </button>
      }
    >
      {!list ? (
        <ListSkeleton rows={3} />
      ) : (
        <>
          <div className="card row" style={{ gap: 10 }}>
            <span className="grow">
              <span className="small muted" style={{ display: 'block' }}>
                Every month in
              </span>
              <b className="money-in" style={{ fontFamily: 'var(--display)', fontSize: 19 }}>
                {ar(monthIn, '+')}
              </b>
            </span>
            <span className="grow">
              <span className="small muted" style={{ display: 'block' }}>
                Every month out
              </span>
              <b style={{ fontFamily: 'var(--display)', fontSize: 19 }}>{ar(monthOut, '-')}</b>
            </span>
          </div>
          {list.length === 0 && <Empty title="Nothing recurring yet">Add your salary, rent, internet or subscriptions once. Memoo adds them on their day and tells you.</Empty>}
          {ins.length > 0 && (
            <>
              <span className="section-label" style={{ margin: '2px 4px 0' }}>
                Income
              </span>
              <div className="card" style={{ padding: '2px 14px' }}>
                {ins.map(row)}
              </div>
            </>
          )}
          {outs.length > 0 && (
            <>
              <span className="section-label" style={{ margin: '2px 4px 0' }}>
                Spending
              </span>
              <div className="card" style={{ padding: '2px 14px' }}>
                {outs.map(row)}
              </div>
            </>
          )}
          {list.length > 0 && <div className="note-dark">Memoo adds each one on its day and tells you with a notification. Switch one off to pause it.</div>}
        </>
      )}
      <RecurringSheet r={editing} cats={settings.cats} onClose={() => setEditing(null)} />
    </Screen>
  );
}

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function RecurringSheet({ r, cats, onClose }: { r: Recurring | 'new' | null; cats: MoneyCat[]; onClose: () => void }) {
  const me = useMe();
  const { toast } = useApp();
  const ask = useAsk();
  const today = isoOf(new Date());
  const [type, setType] = useState<MoneyType>('out');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState('other');
  const [freq, setFreq] = useState<Freq>('monthly');
  const [day, setDay] = useState(1);
  const [weekday, setWeekday] = useState(1);
  const [month, setMonth] = useState(1);
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState<string | null>(null);
  const [step, setStep] = useState<'form' | 'amount'>('form');
  const [picking, setPicking] = useState<'start' | 'end' | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!r) return;
    const x = r === 'new' ? null : r;
    const t = x?.type ?? 'out';
    setType(t);
    setName(x?.name ?? '');
    setAmount(x ? String(x.amount) : '');
    setCat(x?.cat ?? cats.find((c) => c.type === t)?.id ?? 'other');
    setFreq(x?.freq ?? 'monthly');
    setDay(x?.day ?? new Date().getDate());
    setWeekday(x?.weekday ?? new Date().getDay());
    setMonth(x?.month ?? new Date().getMonth() + 1);
    setStart(x?.start || today);
    setEnd(x?.end ?? null);
    setStep('form');
  }, [r, cats, today]);
  if (!r) return null;
  const save = async () => {
    setBusy(true);
    try {
      const input = { name, amount: Number(amount) || 0, type, cat, freq, day, weekday, month, start, end };
      if (r === 'new') await addRecurring(me.uid, input, today);
      else await updateRecurring(me.uid, r.id, input, today, r.lastAdded);
      toast('Saved');
      onClose();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const switchType = (t: MoneyType) => {
    setType(t);
    if (!cats.find((c) => c.id === cat && c.type === t)) setCat(cats.find((c) => c.type === t)?.id ?? 'other');
  };
  return (
    <Sheet open onClose={() => !busy && (step === 'amount' ? setStep('form') : onClose())} title={r === 'new' ? 'New recurring' : 'Edit recurring'}>
      {step === 'amount' ? (
        <div className="stack" style={{ gap: 12 }}>
          <div className="amount-display">
            <span className={amount ? '' : 'muted'}>{amount ? num(Number(amount)) : '0'}</span>
            <small>Ar</small>
          </div>
          <Keypad onKey={(k) => setAmount((a) => typeAmount(a, k))} />
          <button className="btn btn-primary btn-lg btn-block" onClick={() => setStep('form')}>
            Done
          </button>
        </div>
      ) : (
        <div className="stack" style={{ gap: 12 }}>
          <Segmented label="Type" value={type} onChange={switchType} options={[{ value: 'out', label: 'Spending' }, { value: 'in', label: 'Income' }]} />
          <div className="row" style={{ gap: 8 }}>
            <input className="input" style={{ flex: 1.3 }} placeholder={type === 'in' ? 'Salary' : 'Home internet'} aria-label="Name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            <button className="input" style={{ flex: 1, textAlign: 'left', fontWeight: 700 }} onClick={() => setStep('amount')}>
              {amount ? ar(Number(amount)) : <span className="muted">Amount</span>}
            </button>
          </div>
          <FieldLabel>CATEGORY</FieldLabel>
          <div className="chip-wrap">
            {cats
              .filter((c) => c.type === type)
              .map((c) => (
                <button key={c.id} className={`chip${cat === c.id ? ' active' : ''}`} onClick={() => setCat(c.id)}>
                  {c.name}
                </button>
              ))}
          </div>
          <FieldLabel>REPEAT</FieldLabel>
          <Segmented label="Repeat" value={freq} onChange={setFreq} options={[{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} />
          {freq === 'weekly' && (
            <div className="chip-wrap">
              {WD.map((d, i) => (
                <button key={d} className={`chip${weekday === i ? ' active' : ''}`} onClick={() => setWeekday(i)}>
                  {d}
                </button>
              ))}
            </div>
          )}
          {(freq === 'monthly' || freq === 'yearly') && (
            <>
              {freq === 'yearly' && (
                <div className="chip-wrap">
                  {MONTHS.map((m, i) => (
                    <button key={m} className={`chip${month === i + 1 ? ' active' : ''}`} onClick={() => setMonth(i + 1)}>
                      {m}
                    </button>
                  ))}
                </div>
              )}
              <FieldLabel>ON DAY</FieldLabel>
              <div className="day-grid">
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <button key={d} className={day === d ? 'on' : ''} onClick={() => setDay(d)}>
                    {d}
                  </button>
                ))}
              </div>
              {day > 28 && <span className="small muted">In shorter months it is added on the last day.</span>}
            </>
          )}
          <div className="row" style={{ gap: 8 }}>
            <button className="input grow" style={{ textAlign: 'left' }} onClick={() => setPicking('start')}>
              <span className="small muted" style={{ display: 'block', lineHeight: 1 }}>
                Starts
              </span>
              {parseIso(start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
            </button>
            <button className="input grow" style={{ textAlign: 'left' }} onClick={() => setPicking('end')}>
              <span className="small muted" style={{ display: 'block', lineHeight: 1 }}>
                Ends
              </span>
              {end ? parseIso(end).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never'}
            </button>
            {end && (
              <button className="icon-btn soft" aria-label="No end date" onClick={() => setEnd(null)}>
                <Icon name="close" size={18} />
              </button>
            )}
          </div>
          <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={save}>
            {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : 'Save recurring'}
          </button>
          {r !== 'new' && (
            <button
              className="btn btn-danger btn-block"
              disabled={busy}
              onClick={async () => {
                if (!(await ask('Delete this recurring entry?', 'Delete', 'Entries already added stay in your history.'))) return;
                await deleteRecurring(me.uid, r.id).catch((e) => toast(errorText(e)));
                onClose();
              }}
            >
              Delete
            </button>
          )}
        </div>
      )}
      <DateSheet
        open={picking !== null}
        title={picking === 'start' ? 'Starts' : 'Ends'}
        value={picking === 'start' ? start : end}
        min={picking === 'end' ? start : undefined}
        onClose={() => setPicking(null)}
        onPick={(v) => {
          if (picking === 'start') setStart(v);
          else setEnd(v);
          setPicking(null);
        }}
      />
    </Sheet>
  );
}

/* Goal */

export function MoneyGoal() {
  const me = useMe();
  const { toast } = useApp();
  const settings = useMoney(me.uid);
  const now = new Date();
  const year = now.getFullYear();
  const [txns, setTxns] = useState<Txn[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [adding, setAdding] = useState(false);
  useEffect(() => watchTxns(me.uid, `${year}-01`, `${year}-12`, setTxns, () => setTxns([])), [me.uid, year]);
  const goal = settings.goals[String(year)] ?? 0;
  const perMonth = Array.from({ length: now.getMonth() + 1 }, (_, m) => (txns ?? []).filter((t) => t.month === monthKey(year, m)).reduce((s, t) => s + (t.type === 'in' ? t.amount : -t.amount), 0));
  const saved = Math.max(0, perMonth.reduce((a, b) => a + b, 0));
  const plan = goalPlan(goal, saved, now);
  const thisMonth = perMonth[now.getMonth()] ?? 0;
  const needed = goal ? Math.round(goal / 12) : 0;
  const last6 = perMonth.slice(-6);
  const labels = MONTHS.slice(Math.max(0, now.getMonth() - 5), now.getMonth() + 1);

  return (
    <Screen
      title={`My ${year} goal`}
      right={
        goal ? (
          <button className="icon-btn" aria-label="Change the goal" onClick={() => (setValue(String(goal)), setEditing(true))}>
            <Icon name="edit" size={20} />
          </button>
        ) : undefined
      }
    >
      {!txns ? (
        <ListSkeleton rows={3} />
      ) : !goal ? (
        <div className="card stack" style={{ alignItems: 'center', textAlign: 'center', gap: 10, padding: 24 }}>
          <Ring pct={0} size={120} width={12}>
            <Icon name="star" size={34} style={{ color: 'var(--teal)' }} />
          </Ring>
          <b className="title-md">How much do you want to save in {year}?</b>
          <span className="small muted">Memoo follows your progress from your income and spending, and tells you what is left each month.</span>
          <button className="btn btn-primary btn-lg" onClick={() => (setValue(''), setEditing(true))}>
            Set my goal
          </button>
        </div>
      ) : (
        <>
          <div className="card stack" style={{ alignItems: 'center', gap: 8, padding: 18 }}>
            <Ring pct={plan.pct} size={176} width={18}>
              <b style={{ fontFamily: 'var(--display)', fontSize: 38, lineHeight: 1 }}>{plan.pct}%</b>
              <span className="small muted">of the goal</span>
            </Ring>
            <b style={{ fontFamily: 'var(--display)', fontSize: 24 }}>{ar(saved)}</b>
            <span className="small muted">saved of {ar(goal)}</span>
          </div>
          <div className="row" style={{ gap: 10 }}>
            <div className="card grow">
              <span className="small muted" style={{ display: 'block' }}>
                Still to save
              </span>
              <b style={{ fontFamily: 'var(--display)', fontSize: 18 }}>{ar(plan.left)}</b>
            </div>
            <div className="card grow">
              <span className="small muted" style={{ display: 'block' }}>
                Time left
              </span>
              <b style={{ fontFamily: 'var(--display)', fontSize: 18 }}>{plan.daysLeft} days</b>
            </div>
          </div>
          <section className="card stack" style={{ gap: 6 }}>
            <b>Saved each month</b>
            <MonthBars data={last6.map((v) => [Math.max(0, v), 0])} labels={labels} highlight={last6.length - 1} single={{ line: needed, lineLabel: `${num(needed)} Ar a month on average` }} />
          </section>
          {plan.left > 0 ? (
            <div className="tip-card">
              <Icon name="star" size={22} />
              <span className="small">
                <b>
                  Save {ar(plan.perMonth)} {plan.monthsLeft === 1 ? 'more this month' : 'a month'}
                </b>{' '}
                to reach your goal. {thisMonth > 0 ? `You have already saved ${ar(thisMonth)} this month.` : ''}
              </span>
            </div>
          ) : (
            <div className="tip-card ok">
              <Icon name="check" size={22} />
              <span className="small">
                <b>Goal reached!</b> Everything you save now is a bonus.
              </span>
            </div>
          )}
          <button className="btn btn-ghost btn-block" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} /> Add income or an expense
          </button>
        </>
      )}
      <Sheet open={editing} onClose={() => setEditing(false)} title={`Savings goal for ${year}`}>
        <div className="stack" style={{ gap: 12 }}>
          <div className="amount-display">
            <span className={value ? '' : 'muted'}>{value ? num(Number(value)) : '0'}</span>
            <small>Ar</small>
          </div>
          <Keypad onKey={(k) => setValue((a) => typeAmount(a, k))} />
          <button
            className="btn btn-primary btn-lg btn-block"
            disabled={!Number(value)}
            onClick={() =>
              saveGoal(me.uid, year, Number(value))
                .then(() => setEditing(false))
                .catch((e) => toast(errorText(e)))
            }
          >
            Save goal
          </button>
          {goal > 0 && (
            <button className="btn btn-soft btn-block" onClick={() => saveGoal(me.uid, year, 0).then(() => setEditing(false))}>
              Remove the goal
            </button>
          )}
        </div>
      </Sheet>
      <TxnSheet open={adding} cats={settings.cats} txn={null} onClose={() => setAdding(false)} startType="in" />
    </Screen>
  );
}
