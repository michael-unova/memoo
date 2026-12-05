import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar, FaceStack } from '../components/Avatar';
import { useAsk } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { Bubbles, ListSkeleton } from '../components/Loader';
import { CatIcon, Donut, Keypad } from '../components/MoneyBits';
import { DateSheet } from '../components/Pickers';
import { BackButton, Bar, Empty, FieldLabel, Lightbox, Ring, Sheet, Spinner } from '../components/ui';
import { uploadReceipt } from '../data/money';
import {
  PAY_METHODS,
  TRIP_CATS,
  addExpense,
  claimPaid,
  closeTrip,
  createTrip,
  deleteExpense,
  deleteTrip,
  nudgeUnpaid,
  setPayment,
  updateTripMembers,
  watchExpenses,
  watchTrip,
  type Trip,
  type TripExpense,
} from '../data/trips';
import { errorText } from '../data/util';
import { ar, isoOf, num, parseIso, settle, tripTotals, typeAmount } from '../lib/money';
import type { ImageRef } from '../data/types';

const tripCat = (id: string) => TRIP_CATS.find((c) => c.id === id) ?? TRIP_CATS[TRIP_CATS.length - 1];

function dates(t: Pick<Trip, 'start' | 'end'>): string {
  if (!t.start) return '';
  const f = (iso: string) => parseIso(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return t.end && t.end !== t.start ? `${f(t.start)} to ${f(t.end)}` : f(t.start);
}

export function TripCard({ trip }: { trip: Trip }) {
  const me = useMe();
  const { memberById } = useApp();
  const budget = trip.members.length * trip.perPerson;
  const pct = budget ? Math.round((trip.spent / budget) * 100) : 0;
  const pay = trip.payments[me.uid];
  const closed = trip.status === 'closed';
  const status = closed
    ? { text: 'Finished', cls: '' }
    : trip.organiserId === me.uid
      ? { text: `${Object.values(trip.payments).filter((p) => p.status === 'paid').length}/${trip.members.length} paid`, cls: 'ok' }
      : pay?.status === 'paid'
        ? { text: 'You paid', cls: 'ok' }
        : pay?.status === 'claimed'
          ? { text: 'Waiting for confirmation', cls: '' }
          : { text: `Pay ${ar(trip.perPerson)}`, cls: 'due' };
  return (
    <Link to={`/trips/${trip.id}`} className="card trip-card" style={closed ? { opacity: 0.85 } : undefined}>
      <div className="row" style={{ gap: 12 }}>
        <Ring pct={pct} size={58} width={7} color={pct > 100 ? 'var(--red)' : 'var(--teal)'}>
          <b style={{ fontSize: 13 }}>{pct}%</b>
        </Ring>
        <span className="grow" style={{ minWidth: 0 }}>
          <b className="ellipsis" style={{ display: 'block', fontSize: 16 }}>
            {trip.name}
          </b>
          <span className="small muted ellipsis" style={{ display: 'block' }}>
            {dates(trip)} · {trip.members.length} people
          </span>
          <span className="small" style={{ fontWeight: 700 }}>
            {ar(trip.spent)} spent of {ar(budget)}
          </span>
        </span>
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <FaceStack members={trip.members.slice(0, 6).map(memberById)} size={26} />
        <span className={`status-pill ${status.cls}`}>{status.text}</span>
      </div>
    </Link>
  );
}

/* New trip */

export function NewTripSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useMe();
  const { members, conversations, toast } = useApp();
  const nav = useNavigate();
  const today = isoOf(new Date());
  const [name, setName] = useState('');
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [picked, setPicked] = useState<string[]>([]);
  const [groupName, setGroupName] = useState('');
  const [per, setPer] = useState('');
  const [methods, setMethods] = useState<string[]>(['MVola', 'Orange Money', 'Cash']);
  const [step, setStep] = useState<'form' | 'people' | 'amount'>('form');
  const [picking, setPicking] = useState<'start' | 'end' | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setStart(today);
    setEnd(today);
    setPicked([]);
    setGroupName('');
    setPer('');
    setStep('form');
  }, [open, today]);

  const groups = conversations.filter((c) => c.type === 'group');
  const total = (picked.length + 1) * (Number(per) || 0);
  const shown = members.filter((m) => m.uid !== me.uid && m.preferredName.toLowerCase().includes(q.trim().toLowerCase()));

  const create = async () => {
    setBusy(true);
    try {
      const id = await createTrip(me.uid, { name, start, end, members: picked, groupName, perPerson: Number(per) || 0, methods });
      onClose();
      nav(`/trips/${id}`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={() => !busy && (step === 'form' ? onClose() : setStep('form'))} title={step === 'people' ? 'Who is coming?' : step === 'amount' ? 'Each person pays' : 'New group trip'}>
      {step === 'people' ? (
        <div className="stack" style={{ gap: 10 }}>
          {groups.length > 0 && (
            <div className="chip-wrap">
              {groups.slice(0, 8).map((g) => (
                <button
                  key={g.id}
                  className={`chip${groupName === g.name ? ' active' : ''}`}
                  onClick={() => {
                    setGroupName(g.name);
                    setPicked(g.members.filter((u) => u !== me.uid));
                  }}
                >
                  <Icon name="users" size={15} /> {g.name}
                </button>
              ))}
            </div>
          )}
          <input className="input" placeholder="Search a colleague" aria-label="Search a colleague" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="list" style={{ background: 'var(--sand-2)', maxHeight: '44dvh', overflowY: 'auto' }}>
            {shown.map((m) => {
              const on = picked.includes(m.uid);
              return (
                <button key={m.uid} className="list-item" style={{ minHeight: 54 }} aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== m.uid) : [...picked, m.uid])}>
                  <Avatar member={m} size={36} />
                  <span className="grow title">{m.preferredName}</span>
                  <span className={`check${on ? ' on' : ''}`} />
                </button>
              );
            })}
          </div>
          <button className="btn btn-primary btn-lg btn-block" onClick={() => setStep('form')}>
            Done · {picked.length + 1} people with you
          </button>
        </div>
      ) : step === 'amount' ? (
        <div className="stack" style={{ gap: 12 }}>
          <div className="amount-display">
            <span className={per ? '' : 'muted'}>{per ? num(Number(per)) : '0'}</span>
            <small>Ar</small>
          </div>
          <div className="small muted" style={{ textAlign: 'center', marginTop: -8 }}>
            {picked.length + 1} people · budget {ar(total)}
          </div>
          <Keypad onKey={(k) => setPer((a) => typeAmount(a, k))} />
          <button className="btn btn-primary btn-lg btn-block" onClick={() => setStep('form')}>
            Done
          </button>
        </div>
      ) : (
        <div className="stack" style={{ gap: 12 }}>
          <input className="input" style={{ fontSize: 17, fontWeight: 600 }} placeholder="Trip name (e.g. Ampefy weekend)" aria-label="Trip name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <div className="row" style={{ gap: 8 }}>
            <button className="input row grow" style={{ gap: 8 }} onClick={() => setPicking('start')} aria-label="From">
              <Icon name="calendar" size={17} style={{ color: 'var(--teal)' }} />
              <span className="ellipsis">{parseIso(start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
            </button>
            <span className="muted small">to</span>
            <button className="input row grow" style={{ gap: 8 }} onClick={() => setPicking('end')} aria-label="To">
              <Icon name="calendar" size={17} style={{ color: 'var(--teal)' }} />
              <span className="ellipsis">{parseIso(end).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
            </button>
          </div>
          <FieldLabel>WHO IS COMING</FieldLabel>
          <button className="pick-row" onClick={() => setStep('people')}>
            <span className="icon-btn" style={{ background: 'var(--ink)', color: '#F0743E' }}>
              <Icon name="users" size={18} />
            </span>
            <span className="grow" style={{ minWidth: 0, textAlign: 'left' }}>
              <b style={{ display: 'block' }}>{picked.length ? (groupName ? groupName : `${picked.length} colleague${picked.length > 1 ? 's' : ''}`) : 'Pick people or a group'}</b>
              <span className="small muted">{picked.length ? `${picked.length + 1} people with you` : 'You are the organiser'}</span>
            </span>
            <FaceStack members={picked.slice(0, 4).map((u) => members.find((m) => m.uid === u))} size={24} />
          </button>
          <FieldLabel>EACH PERSON PAYS</FieldLabel>
          <div className="row" style={{ gap: 8, alignItems: 'stretch' }}>
            <button className="input grow" style={{ height: 56, textAlign: 'left', fontFamily: 'var(--display)', fontWeight: 700, fontSize: 20 }} onClick={() => setStep('amount')}>
              {per ? ar(Number(per)) : <span className="muted" style={{ fontSize: 15, fontFamily: 'var(--font)' }}>Tap to enter</span>}
            </button>
            <span className="budget-box">
              <small>Trip budget</small>
              <b>{ar(total)}</b>
            </span>
          </div>
          <FieldLabel>PAY THE ORGANISER BY</FieldLabel>
          <div className="chip-wrap">
            {PAY_METHODS.map((m) => {
              const on = methods.includes(m);
              return (
                <button key={m} className={`chip${on ? ' active' : ''}`} onClick={() => setMethods(on ? methods.filter((x) => x !== m) : [...methods, m])}>
                  {m}
                </button>
              );
            })}
          </div>
          <span className="small muted">Everyone gets a notification and can follow the money live. Memoo keeps the record: the money itself moves by MVola, Orange Money or cash.</span>
          <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={create}>
            {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : 'Create trip'}
          </button>
        </div>
      )}
      <DateSheet
        open={picking !== null}
        title={picking === 'start' ? 'First day' : 'Last day'}
        value={picking === 'start' ? start : end}
        min={picking === 'end' ? start : undefined}
        onClose={() => setPicking(null)}
        onPick={(v) => {
          if (picking === 'start') {
            setStart(v);
            if (end < v) setEnd(v);
          } else setEnd(v);
          setPicking(null);
        }}
      />
    </Sheet>
  );
}

/* Trip dashboard */

function useTrip(id: string) {
  const [trip, setTrip] = useState<Trip | null | undefined>(undefined);
  const [expenses, setExpenses] = useState<TripExpense[] | null>(null);
  useEffect(() => watchTrip(id, setTrip, () => setTrip(null)), [id]);
  useEffect(() => watchExpenses(id, setExpenses, () => setExpenses([])), [id]);
  return { trip, expenses };
}

export function TripDetail() {
  const { id = '' } = useParams();
  const me = useMe();
  const { memberById, toast } = useApp();
  const nav = useNavigate();
  const ask = useAsk();
  const { trip, expenses } = useTrip(id);
  const [adding, setAdding] = useState(false);
  const [paySheet, setPaySheet] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [all, setAll] = useState(false);

  if (trip === undefined) return <Spinner text="Opening the trip" />;
  if (trip === null)
    return (
      <main className="screen no-nav">
        <header className="topbar">
          <BackButton to="/space?tab=balance&sub=trips" />
          <h1>Trip</h1>
        </header>
        <Empty title="This trip no longer exists">The organiser may have deleted it.</Empty>
      </main>
    );

  const organiser = trip.organiserId === me.uid;
  const tot = tripTotals(trip, expenses ?? []);
  const pct = tot.budget ? Math.round((tot.spent / tot.budget) * 100) : 0;
  const myPay = trip.payments[me.uid];
  const name = (u: string) => (u === 'pot' ? 'The pot' : u === me.uid ? 'You' : memberById(u)?.preferredName ?? 'Someone');
  const closed = trip.status === 'closed';
  const list = expenses ?? [];

  return (
    <main className="screen no-nav">
      <header className="topbar">
        <BackButton to="/space?tab=balance&sub=trips" />
        <div className="grow">
          <h1 style={{ fontSize: 19 }}>{trip.name}</h1>
          <div className="small muted ellipsis">
            {dates(trip)} · {organiser ? 'you organise' : `${name(trip.organiserId)} organises`}
          </div>
        </div>
        {!closed && (
          <button className="btn btn-primary add-btn" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} stroke={2.6} /> Add
          </button>
        )}
        <button className="icon-btn" aria-label="More" onClick={() => setMenu(true)}>
          <Icon name="more" size={20} />
        </button>
      </header>
      <div className="pad stack" style={{ gap: 10 }}>
        {closed && <TripSummary trip={trip} expenses={list} />}

        {!closed && (
          <div className="trip-hero">
            <div className="row" style={{ gap: 16 }}>
              <Ring pct={pct} size={104} width={12} color={pct > 100 ? '#F7A77F' : '#7FD8C2'} track="rgba(255,255,255,0.12)">
                <b style={{ fontFamily: 'var(--display)', fontSize: 22 }}>{pct}%</b>
                <span style={{ fontSize: 11, color: '#B9BDC8' }}>used</span>
              </Ring>
              <span className="grow" style={{ minWidth: 0 }}>
                <span className="small" style={{ color: '#B9BDC8' }}>
                  Spent so far
                </span>
                <span className="money-big" style={{ fontSize: 26 }}>
                  {num(tot.spent)} <small>Ar</small>
                </span>
                <span className="small" style={{ color: '#B9BDC8' }}>
                  of a {ar(tot.budget)} budget
                </span>
              </span>
            </div>
            <div className="money-split three">
              <span>
                <small style={{ color: '#7FD8C2' }}>Collected</small>
                <b>{ar(tot.collected)}</b>
              </span>
              <span>
                <small style={{ color: '#F7A77F' }}>Spent</small>
                <b>{ar(tot.spent)}</b>
              </span>
              <span>
                <small style={{ color: '#D0D4DE' }}>Left</small>
                <b>{tot.left < 0 ? '-' : ''}{ar(tot.left)}</b>
              </span>
            </div>
          </div>
        )}

        {!closed && !organiser && myPay?.status !== 'paid' && (
          <div className={`card pay-card${myPay ? ' waiting' : ''}`}>
            <span className="grow">
              <b style={{ display: 'block' }}>{myPay ? 'Waiting for the organiser to confirm' : `Your share: ${ar(trip.perPerson)}`}</b>
              <span className="small muted">{myPay ? `You said you paid by ${myPay.method}.` : `Pay ${name(trip.organiserId)} by ${trip.methods.join(', ') || 'any way you agree'}, then tap I paid.`}</span>
            </span>
            {!myPay && (
              <button className="btn btn-primary" onClick={() => setPaySheet(true)}>
                I paid
              </button>
            )}
          </div>
        )}

        <Link to={`/trips/${trip.id}/paid`} className="card link-card stack" style={{ gap: 10 }}>
          <span className="row" style={{ justifyContent: 'space-between' }}>
            <b>
              {tot.paidCount} of {trip.members.length} have paid
            </b>
            <span className="link-btn">Details</span>
          </span>
          <div className="paid-strip">
            {trip.members.map((u) => {
              const p = trip.payments[u];
              return (
                <span key={u} className={`paid-face${p?.status === 'paid' ? ' ok' : ''}`}>
                  <span style={{ position: 'relative', display: 'inline-flex' }}>
                    <Avatar member={memberById(u)} size={36} badge={false} />
                    {p?.status === 'paid' && (
                      <span className="tick">
                        <Icon name="check" size={10} stroke={3.4} />
                      </span>
                    )}
                  </span>
                  <span className="ellipsis">{u === me.uid ? 'You' : (memberById(u)?.preferredName ?? '').split(' ')[0]}</span>
                </span>
              );
            })}
          </div>
        </Link>

        <section className="card" style={{ padding: '12px 14px 4px' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <b>Spending</b>
            {list.length > 5 && (
              <button className="link-btn" onClick={() => setAll(!all)}>
                {all ? 'Show less' : `See all ${list.length}`}
              </button>
            )}
          </div>
          {expenses === null ? (
            <ListSkeleton rows={2} />
          ) : list.length === 0 ? (
            <p className="small muted" style={{ margin: '10px 0 12px' }}>
              Nothing spent yet. Anyone on the trip can add an expense, with a photo of the receipt.
            </p>
          ) : (
            (all ? list : list.slice(0, 5)).map((e) => {
              const c = tripCat(e.category);
              const mine = e.authorId === me.uid || organiser;
              return (
                <div key={e.id} className="txn-row" style={{ cursor: 'default' }}>
                  <CatIcon cat={c} />
                  <span className="grow" style={{ minWidth: 0 }}>
                    <b className="ellipsis" style={{ display: 'block', fontSize: 14 }}>
                      {e.label}
                    </b>
                    <span className="small muted ellipsis" style={{ display: 'block' }}>
                      {e.date ? parseIso(e.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }) : ''} · {e.paidBy === 'pot' ? 'paid from the pot' : `${name(e.paidBy)} paid, the pot pays back`}
                    </span>
                    {e.paidBy !== 'pot' && !closed && <span className="owed-tag">Owed to {name(e.paidBy)}</span>}
                  </span>
                  <span className="stack" style={{ gap: 4, alignItems: 'flex-end' }}>
                    <b style={{ fontSize: 14 }}>{ar(e.amount)}</b>
                    <span className="row" style={{ gap: 2 }}>
                      {e.receipt && (
                        <button className="icon-btn plain sm" aria-label="See the receipt" onClick={() => setViewing(e.receipt!.url)}>
                          <Icon name="image" size={16} />
                        </button>
                      )}
                      {mine && !closed && (
                        <button className="icon-btn plain sm" aria-label={`Delete ${e.label}`} onClick={async () => (await ask('Delete this expense?', 'Delete')) && deleteExpense(trip.id, e.id).catch((er) => toast(errorText(er)))}>
                          <Icon name="trash" size={16} />
                        </button>
                      )}
                    </span>
                  </span>
                </div>
              );
            })
          )}
        </section>

        {!closed && organiser && (
          <button className="btn btn-dark btn-lg btn-block" onClick={() => setFinishing(true)}>
            Finish the trip and share back
          </button>
        )}
      </div>

      <ExpenseSheet open={adding} trip={trip} onClose={() => setAdding(false)} />
      <PaySheet open={paySheet} trip={trip} onClose={() => setPaySheet(false)} />
      <Sheet open={finishing} onClose={() => setFinishing(false)} title="Finish the trip?">
        <div className="stack">
          <TripSummary trip={trip} expenses={list} preview />
          <button
            className="btn btn-primary btn-lg btn-block"
            onClick={async () => {
              try {
                await closeTrip(trip.id, true);
                setFinishing(false);
                toast('Trip finished. Everyone got their result.');
              } catch (e) {
                toast(errorText(e));
              }
            }}
          >
            Finish and notify everyone
          </button>
        </div>
      </Sheet>
      <Sheet open={menu} onClose={() => setMenu(false)} title={trip.name}>
        <div className="list" style={{ background: 'var(--sand-2)' }}>
          <Link to={`/trips/${trip.id}/paid`} className="list-item" onClick={() => setMenu(false)}>
            <Icon name="users" />
            <span className="grow title">Who has paid</span>
          </Link>
          {organiser && closed && (
            <button className="list-item" onClick={() => (setMenu(false), closeTrip(trip.id, false).catch((e) => toast(errorText(e))))}>
              <Icon name="rotate" />
              <span className="grow title">Reopen the trip</span>
            </button>
          )}
          {organiser && (
            <button
              className="list-item"
              onClick={async () => {
                setMenu(false);
                if (!(await ask('Delete this trip?', 'Delete trip', 'The trip and all its expenses disappear for everyone.'))) return;
                await deleteTrip(trip.id).catch((e) => toast(errorText(e)));
                nav('/space?tab=balance&sub=trips');
              }}
            >
              <Icon name="trash" style={{ color: '#A11D1D' }} />
              <span className="grow title" style={{ color: '#A11D1D' }}>
                Delete trip
              </span>
            </button>
          )}
          {!organiser && (
            <button
              className="list-item"
              onClick={async () => {
                setMenu(false);
                if (!(await ask('Leave this trip?', 'Leave'))) return;
                await updateTripMembers(trip.id, trip.members.filter((u) => u !== me.uid)).catch((e) => toast(errorText(e)));
                nav('/space?tab=balance&sub=trips');
              }}
            >
              <Icon name="logout" />
              <span className="grow title">Leave the trip</span>
            </button>
          )}
        </div>
      </Sheet>
      <Lightbox src={viewing} onClose={() => setViewing(null)} />
    </main>
  );
}

function TripSummary({ trip, expenses, preview }: { trip: Trip; expenses: TripExpense[]; preview?: boolean }) {
  const me = useMe();
  const { memberById } = useApp();
  const tot = tripTotals(trip, expenses);
  const bal = settle(trip, expenses);
  const name = (u: string) => (u === me.uid ? 'You' : memberById(u)?.preferredName ?? 'Someone');
  const mine = bal[me.uid] ?? 0;
  const owedPeople = Object.keys(tot.owed);
  const byCat = TRIP_CATS.map((c) => ({ c, v: expenses.filter((e) => e.category === c.id).reduce((s, e) => s + e.amount, 0) })).filter((x) => x.v > 0);
  const plain = trip.members.filter((u) => !owedPeople.includes(u)).map((u) => bal[u] ?? 0);
  const uniform = plain.length > 1 && plain.every((v) => v === plain[0]) && plain[0] > 0;
  const headline = uniform ? `Everyone gets ${ar(plain[0])} back` : mine > 0 ? `${preview ? 'You will get' : 'You get'} ${ar(mine)} back` : mine < 0 ? `You still owe ${ar(-mine)}` : 'You are all even';
  const under = tot.budget - tot.spent;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="done-hero">
        <span className="done-tick">
          <Icon name="check" size={26} stroke={3} />
        </span>
        <b className="title-md" style={{ color: 'var(--teal-dark)' }}>
          {headline}
        </b>
        <span className="small" style={{ color: 'var(--teal-dark)' }}>
          {under >= 0 ? `The trip came in ${ar(under)} under budget.` : `The trip went ${ar(-under)} over budget.`}
        </span>
      </div>
      <div className="card" style={{ padding: '8px 14px' }}>
        <div className="sum-line">
          <span>Collected ({tot.paidCount} × {num(trip.perPerson)})</span>
          <b>{ar(tot.collected)}</b>
        </div>
        <div className="sum-line">
          <span>Spent from the pot</span>
          <b>{ar(tot.spentPot, '-')}</b>
        </div>
        {owedPeople.map((u) => (
          <div key={u} className="sum-line">
            <span>Pay back {name(u)}</span>
            <b style={{ color: 'var(--clay)' }}>{ar(tot.owed[u], '-')}</b>
          </div>
        ))}
        <div className="sum-line total">
          <span>Left to share</span>
          <b style={{ color: 'var(--teal)' }}>{ar(tot.collected - tot.spentPot - owedPeople.reduce((s, u) => s + tot.owed[u], 0))}</b>
        </div>
      </div>
      <div className="card" style={{ padding: '6px 14px' }}>
        {trip.members.map((u) => {
          const v = bal[u] ?? 0;
          return (
            <div key={u} className="sum-line">
              <span className="row" style={{ gap: 8 }}>
                <Avatar member={memberById(u)} size={26} badge={false} />
                {name(u)}
              </span>
              <b style={{ color: v > 0 ? 'var(--teal)' : v < 0 ? 'var(--clay)' : 'var(--muted)' }}>{v > 0 ? `gets ${ar(v)}` : v < 0 ? `owes ${ar(-v)}` : 'even'}</b>
            </div>
          );
        })}
      </div>
      {byCat.length > 0 && (
        <div className="card row" style={{ gap: 14 }}>
          <Donut parts={byCat.map((x) => ({ value: x.v, color: x.c.color }))} size={104} width={16} />
          <div className="grow stack" style={{ gap: 6, fontSize: 13 }}>
            <span className="small muted">{ar(tot.spent)} in total</span>
            {byCat.map((x) => (
              <span key={x.c.id} className="row" style={{ gap: 8 }}>
                <i className="dot" style={{ background: x.c.color }} />
                <span className="grow">{x.c.name}</span>
                <b>{ar(x.v)}</b>
              </span>
            ))}
          </div>
        </div>
      )}
      {!preview && <span className="small muted" style={{ textAlign: 'center' }}>Memoo works out who gets what, so nobody has to count.</span>}
    </div>
  );
}

function PaySheet({ open, trip, onClose }: { open: boolean; trip: Trip; onClose: () => void }) {
  const me = useMe();
  const { toast } = useApp();
  const methods = trip.methods.length ? trip.methods : PAY_METHODS;
  return (
    <Sheet open={open} onClose={onClose} title="How did you pay?">
      <div className="stack">
        <span className="small muted">The organiser gets a notification and confirms when the money arrives.</span>
        {methods.map((m) => (
          <button
            key={m}
            className="btn btn-soft btn-lg btn-block"
            onClick={() =>
              claimPaid(trip.id, me.uid, m)
                .then(() => {
                  toast('Sent to the organiser');
                  onClose();
                })
                .catch((e) => toast(errorText(e)))
            }
          >
            {m}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function ExpenseSheet({ open, trip, onClose }: { open: boolean; trip: Trip; onClose: () => void }) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const today = isoOf(new Date());
  const [amount, setAmount] = useState('');
  const [label, setLabel] = useState('');
  const [cat, setCat] = useState('food');
  const [paidBy, setPaidBy] = useState('pot');
  const [date, setDate] = useState(today);
  const [receipt, setReceipt] = useState<ImageRef | null>(null);
  const [step, setStep] = useState<'amount' | 'details'>('amount');
  const [whoOpen, setWhoOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setAmount('');
    setLabel('');
    setCat('food');
    setPaidBy('pot');
    setDate(today >= trip.start && (!trip.end || today <= trip.end) ? today : trip.start || today);
    setReceipt(null);
    setStep('amount');
  }, [open, today, trip.start, trip.end]);

  const value = Number(amount) || 0;
  const save = async () => {
    setBusy(true);
    try {
      await addExpense(trip.id, me.uid, { amount: value, label, category: cat, paidBy, date, receipt });
      toast(`Added: ${ar(value)}`);
      onClose();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      setReceipt(await uploadReceipt(`trips/${trip.id}`, me.uid, f));
    } catch (e) {
      toast(errorText(e));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title="New trip expense">
      <div className="stack" style={{ gap: 12 }}>
        <div className="amount-display" onClick={() => setStep('amount')}>
          <span className={value ? '' : 'muted'}>{value ? num(value) : '0'}</span>
          <small>Ar</small>
        </div>
        {step === 'amount' ? (
          <>
            <Keypad onKey={(k) => setAmount((a) => typeAmount(a, k))} />
            <button className="btn btn-primary btn-lg btn-block" disabled={!value} onClick={() => setStep('details')}>
              Next
            </button>
          </>
        ) : (
          <>
            <input className="input" placeholder="What for? (e.g. Lunch at the lake)" aria-label="What for" maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} />
            <FieldLabel>CATEGORY</FieldLabel>
            <div className="cat-scroll">
              {TRIP_CATS.map((c) => (
                <button key={c.id} className={`cat-pick${cat === c.id ? ' on' : ''}`} style={{ ['--cc' as string]: c.color }} onClick={() => setCat(c.id)} aria-pressed={cat === c.id}>
                  <CatIcon cat={c} size={44} />
                  <span className="ellipsis">{c.name}</span>
                </button>
              ))}
            </div>
            <FieldLabel>WHO PAID</FieldLabel>
            <button className={`radio-card${paidBy === 'pot' ? ' on' : ''}`} onClick={() => setPaidBy('pot')}>
              <span className="radio" />
              <span className="grow">
                <b>The pot</b>
                <span className="small muted" style={{ display: 'block' }}>
                  Money already collected
                </span>
              </span>
            </button>
            <button className={`radio-card${paidBy !== 'pot' ? ' on' : ''}`} onClick={() => setWhoOpen(true)}>
              <span className="radio" />
              <span className="grow">
                <b>{paidBy !== 'pot' ? `${paidBy === me.uid ? 'I' : memberById(paidBy)?.preferredName ?? 'Someone'} paid from their own pocket` : 'A person, from their own pocket'}</b>
                <span className="small muted" style={{ display: 'block' }}>
                  The pot pays them back at the end
                </span>
              </span>
            </button>
            <div className="chip-wrap">
              <button className="chip active" onClick={() => setPicking(true)}>
                <Icon name="calendar" size={15} /> {parseIso(date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
              </button>
              <button className={`chip${receipt ? ' active' : ''}`} disabled={uploading} onClick={() => (receipt ? setReceipt(null) : fileRef.current?.click())}>
                {uploading ? <Bubbles size={22} /> : <Icon name={receipt ? 'close' : 'camera'} size={15} />} {receipt ? 'Receipt added' : 'Add receipt photo'}
              </button>
            </div>
            <button className="btn btn-primary btn-lg btn-block" disabled={busy || !value} onClick={save}>
              {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : 'Add expense'}
            </button>
          </>
        )}
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ''))} />
      </div>
      <Sheet open={whoOpen} onClose={() => setWhoOpen(false)} title="Who paid?">
        <div className="list" style={{ background: 'var(--sand-2)' }}>
          {trip.members.map((u) => (
            <button key={u} className="list-item" style={{ minHeight: 54 }} onClick={() => (setPaidBy(u), setWhoOpen(false))}>
              <Avatar member={memberById(u)} size={36} />
              <span className="grow title">{u === me.uid ? 'Me' : memberById(u)?.preferredName ?? 'Someone'}</span>
              {paidBy === u && <Icon name="check" style={{ color: 'var(--teal)' }} />}
            </button>
          ))}
        </div>
      </Sheet>
      <DateSheet open={picking} title="Day" value={date} onClose={() => setPicking(false)} onPick={(v) => (setDate(v), setPicking(false))} />
    </Sheet>
  );
}

/* Who has paid */

export function TripPaid() {
  const { id = '' } = useParams();
  const me = useMe();
  const { memberById, toast } = useApp();
  const { trip } = useTrip(id);
  const [marking, setMarking] = useState<string | null>(null);
  const unpaid = useMemo(() => (trip ? trip.members.filter((u) => trip.payments[u]?.status !== 'paid' && u !== trip.organiserId) : []), [trip]);

  if (trip === undefined) return <Spinner />;
  if (trip === null)
    return (
      <main className="screen no-nav">
        <header className="topbar">
          <BackButton to="/space?tab=balance&sub=trips" />
          <h1>Who has paid</h1>
        </header>
        <Empty title="This trip no longer exists" />
      </main>
    );
  const organiser = trip.organiserId === me.uid;
  const paid = trip.members.filter((u) => trip.payments[u]?.status === 'paid');
  const collected = paid.length * trip.perPerson;
  const budget = trip.members.length * trip.perPerson;
  const order = [...trip.members].sort((a, b) => {
    const r = (u: string) => (trip.payments[u]?.status === 'paid' ? 2 : trip.payments[u] ? 1 : 0);
    return r(a) - r(b);
  });

  return (
    <main className="screen no-nav">
      <header className="topbar">
        <BackButton to={`/trips/${trip.id}`} />
        <div className="grow">
          <h1 style={{ fontSize: 19 }}>Who has paid</h1>
          <div className="small muted ellipsis">
            {trip.name} · {ar(trip.perPerson)} each
          </div>
        </div>
      </header>
      <div className="pad stack" style={{ gap: 10 }}>
        <div className="card stack" style={{ gap: 8 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
            <b style={{ fontFamily: 'var(--display)', fontSize: 22 }}>{ar(collected)}</b>
            <span className="small muted">of {ar(budget)}</span>
          </div>
          <Bar pct={budget ? (collected / budget) * 100 : 0} height={10} />
          <span className="small muted">
            {paid.length} of {trip.members.length} people have paid
          </span>
        </div>
        <div className="card" style={{ padding: '2px 14px' }}>
          {order.map((u) => {
            const p = trip.payments[u];
            return (
              <div key={u} className="pay-row">
                <Avatar member={memberById(u)} size={38} />
                <span className="grow" style={{ minWidth: 0 }}>
                  <b className="ellipsis" style={{ display: 'block' }}>
                    {u === me.uid ? 'You' : memberById(u)?.preferredName ?? 'Someone'}
                    {u === trip.organiserId ? ' · organiser' : ''}
                  </b>
                  <span className="small muted">{p ? `${p.method}${p.at ? ` · ${new Date(p.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}${p.status === 'claimed' ? ' · says they paid' : ''}` : 'Not paid yet'}</span>
                </span>
                {p?.status === 'paid' ? (
                  <button className="status-pill ok" disabled={!organiser} onClick={() => organiser && setPayment(trip.id, u, null).catch((e) => toast(errorText(e)))} aria-label={organiser ? 'Undo payment' : 'Paid'}>
                    <Icon name="check" size={12} stroke={3} /> Paid
                  </button>
                ) : organiser ? (
                  <button className="status-pill due" onClick={() => setMarking(u)}>
                    {p ? 'Confirm' : 'Mark paid'}
                  </button>
                ) : (
                  <span className="status-pill due">{p ? 'Checking' : 'Not yet'}</span>
                )}
              </div>
            );
          })}
        </div>
        {organiser && unpaid.length > 0 && (
          <button
            className="btn btn-primary btn-lg btn-block"
            onClick={() =>
              nudgeUnpaid(trip.id, me.uid, unpaid)
                .then(() => toast(`Reminder sent to ${unpaid.length} ${unpaid.length > 1 ? 'people' : 'person'}`))
                .catch((e) => toast(errorText(e)))
            }
          >
            <Icon name="bell" size={18} /> Remind {unpaid.length === 1 ? memberById(unpaid[0])?.preferredName ?? '1 person' : `${unpaid.length} people`}
          </button>
        )}
        <span className="small muted" style={{ textAlign: 'center' }}>
          {organiser ? 'Tap a person to confirm when their money arrives.' : 'Each person taps "I paid" with how they paid. The organiser confirms when the money arrives.'}
        </span>
      </div>
      <Sheet open={!!marking} onClose={() => setMarking(null)} title="How did they pay?">
        <div className="stack">
          {(trip.methods.length ? trip.methods : PAY_METHODS).map((m) => (
            <button
              key={m}
              className="btn btn-soft btn-lg btn-block"
              onClick={() =>
                setPayment(trip.id, marking!, m)
                  .then(() => setMarking(null))
                  .catch((e) => toast(errorText(e)))
              }
            >
              {m}
            </button>
          ))}
        </div>
      </Sheet>
    </main>
  );
}
