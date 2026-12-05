import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp, useMe } from '../AppContext';
import { useAsk } from './Dialog';
import { Icon } from './Icon';
import { Bubbles } from './Loader';
import { DateSheet } from './Pickers';
import { Lightbox, Segmented, Sheet } from './ui';
import { addTxn, deleteTxn, updateTxn, uploadReceipt, type Txn } from '../data/money';
import { errorText } from '../data/util';
import { CAT_ICONS, ar, isoOf, num, parseIso, typeAmount, type MoneyCat, type MoneyType } from '../lib/money';
import type { ImageRef } from '../data/types';

export function CatIcon({ cat, size = 40 }: { cat: Pick<MoneyCat, 'icon' | 'color'> | undefined; size?: number }) {
  const color = cat?.color ?? '#8A8E99';
  return (
    <span className="cat-icon" style={{ width: size, height: size, borderRadius: size * 0.32, background: `${color}22`, color }} aria-hidden="true">
      <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={CAT_ICONS[cat?.icon ?? 'dots'] ?? CAT_ICONS.dots} />
      </svg>
    </span>
  );
}

export function catOf(cats: MoneyCat[], id: string): MoneyCat {
  return cats.find((c) => c.id === id) ?? { id, name: 'Other', type: 'out', color: '#8A8E99', icon: 'dots', limit: 0 };
}

export function TxnRow({ t, cats, onOpen }: { t: Txn; cats: MoneyCat[]; onOpen?: () => void }) {
  const c = catOf(cats, t.cat);
  const day = parseIso(t.date);
  const today = isoOf(new Date());
  const label = t.date === today ? 'Today' : day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return (
    <button className="txn-row" onClick={onOpen} disabled={!onOpen}>
      <CatIcon cat={c} />
      <span className="grow" style={{ minWidth: 0 }}>
        <b className="ellipsis" style={{ display: 'block', fontSize: 14 }}>
          {t.name || c.name}
        </b>
        <span className="small muted ellipsis" style={{ display: 'block' }}>
          {label}
          {t.recurringId ? ' · repeats' : ''}
          {t.receipt ? ' · receipt' : ''}
          {t.note ? ` · ${t.note}` : ''}
        </span>
      </span>
      <b className={t.type === 'in' ? 'money-in' : 'money-out'}>{ar(t.amount, t.type === 'in' ? '+' : '-')}</b>
    </button>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'back'];

export function Keypad({ onKey }: { onKey: (k: string) => void }) {
  return (
    <div className="keypad">
      {KEYS.map((k) => (
        <button key={k} type="button" onClick={() => onKey(k)} aria-label={k === 'back' ? 'Delete' : k}>
          {k === 'back' ? <Icon name="back" size={22} /> : k}
        </button>
      ))}
    </div>
  );
}

/** Quick add (or edit) of one income or expense. */
export function TxnSheet({ open, cats, txn, onClose, startType = 'out' }: { open: boolean; cats: MoneyCat[]; txn: Txn | null; onClose: () => void; startType?: MoneyType }) {
  const me = useMe();
  const { toast } = useApp();
  const ask = useAsk();
  const [type, setType] = useState<MoneyType>('out');
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState('food');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(isoOf(new Date()));
  const [receipt, setReceipt] = useState<ImageRef | null>(null);
  const [showNote, setShowNote] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const t = txn?.type ?? startType;
    setType(t);
    setAmount(txn ? String(txn.amount) : '');
    setCat(txn?.cat ?? cats.find((c) => c.type === t)?.id ?? 'other');
    setName(txn?.name ?? '');
    setNote(txn?.note ?? '');
    setShowNote(!!txn?.note || !!txn?.name);
    setDate(txn?.date ?? isoOf(new Date()));
    setReceipt(txn?.receipt ?? null);
  }, [open, txn, cats, startType]);

  const list = cats.filter((c) => c.type === type);
  const switchType = (t: MoneyType) => {
    setType(t);
    if (!cats.find((c) => c.id === cat && c.type === t)) setCat(cats.find((c) => c.type === t)?.id ?? 'other');
  };
  const today = isoOf(new Date());
  const value = Number(amount) || 0;
  const current = catOf(cats, cat);

  const save = async () => {
    if (!value) return toast('Type an amount first');
    setBusy(true);
    try {
      const input = { type, amount: value, cat, name, note, date, receipt };
      if (txn) await updateTxn(me.uid, txn.id, input);
      else await addTxn(me.uid, input);
      toast(txn ? 'Saved' : `${type === 'in' ? 'Income' : 'Expense'} added: ${ar(value)}`);
      onClose();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const pickReceipt = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      setReceipt(await uploadReceipt('money', me.uid, f));
    } catch (e) {
      toast(errorText(e));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title={txn ? 'Edit' : 'Quick add'}>
      <div className="stack" style={{ gap: 12 }}>
        <Segmented
          label="Type"
          value={type}
          onChange={switchType}
          options={[
            { value: 'out', label: <span style={{ color: type === 'out' ? 'var(--clay)' : undefined }}>Expense</span> },
            { value: 'in', label: <span style={{ color: type === 'in' ? 'var(--teal)' : undefined }}>Income</span> },
          ]}
        />
        <div className="amount-display" aria-live="polite">
          <span className={value ? '' : 'muted'}>{value ? num(value) : '0'}</span>
          <small>Ar</small>
        </div>
        <div className="small muted" style={{ textAlign: 'center', marginTop: -8 }}>
          {current.name} · {date === today ? 'Today' : parseIso(date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
          {name ? ` · ${name}` : ''}
        </div>
        <div className="cat-scroll" role="radiogroup" aria-label="Category">
          {list.map((c) => (
            <button key={c.id} role="radio" aria-checked={cat === c.id} className={`cat-pick${cat === c.id ? ' on' : ''}`} onClick={() => setCat(c.id)} style={{ ['--cc' as string]: c.color }}>
              <CatIcon cat={c} size={44} />
              <span className="ellipsis">{c.name}</span>
            </button>
          ))}
        </div>
        <div className="chip-wrap">
          <button className={`chip${date === today ? ' active' : ''}`} onClick={() => setPicking(true)}>
            <Icon name="calendar" size={15} /> {date === today ? 'Today' : parseIso(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
          </button>
          <button className={`chip${showNote ? ' active' : ''}`} onClick={() => setShowNote(!showNote)}>
            <Icon name="edit" size={15} /> Note
          </button>
          <button className={`chip${receipt ? ' active' : ''}`} onClick={() => (receipt ? setViewing(receipt.url) : fileRef.current?.click())} disabled={uploading}>
            {uploading ? <Bubbles size={22} /> : <Icon name="camera" size={15} />} {receipt ? 'Receipt added' : 'Receipt'}
          </button>
          {receipt && (
            <button className="chip" onClick={() => setReceipt(null)} aria-label="Remove the receipt">
              <Icon name="close" size={15} />
            </button>
          )}
        </div>
        {showNote && (
          <div className="stack" style={{ gap: 8 }}>
            <input className="input" placeholder={type === 'in' ? 'What is it? (e.g. December salary)' : 'What did you buy? (e.g. Lunch with the team)'} aria-label="Name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            <input className="input" placeholder="Note (optional)" aria-label="Note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        )}
        <Keypad onKey={(k) => setAmount((a) => typeAmount(a, k))} />
        <button className="btn btn-primary btn-lg btn-block" disabled={busy || !value} onClick={save}>
          {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : txn ? 'Save' : type === 'in' ? 'Add income' : 'Add expense'}
        </button>
        {txn && (
          <button
            className="btn btn-danger btn-block"
            disabled={busy}
            onClick={async () => {
              if (!(await ask('Delete this entry?', 'Delete'))) return;
              await deleteTxn(me.uid, txn).catch((e) => toast(errorText(e)));
              onClose();
            }}
          >
            Delete
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => (pickReceipt(e.target.files?.[0]), (e.target.value = ''))} />
      </div>
      <DateSheet open={picking} title="Day" value={date} onClose={() => setPicking(false)} onPick={(v) => (setDate(v), setPicking(false))} />
      <Lightbox src={viewing} onClose={() => setViewing(null)} />
    </Sheet>
  );
}

/** Grouped bars: income and spending per month. */
export function MonthBars({ data, labels, highlight, single }: { data: [number, number][]; labels: string[]; highlight: number; single?: { line?: number; lineLabel?: string } }) {
  const W = 320;
  const H = 120;
  const max = Math.max(1, ...data.flat(), single?.line ?? 0);
  const n = data.length;
  const group = W / n;
  const bw = single ? Math.min(28, group * 0.5) : Math.min(14, group * 0.3);
  const y = (v: number) => H - 18 - (v / max) * (H - 30);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Chart by month">
      {single?.line ? (
        <>
          <line x1="4" x2={W - 4} y1={y(single.line)} y2={y(single.line)} stroke="var(--clay)" strokeWidth="1.6" strokeDasharray="5 4" />
          <text x="6" y={Math.max(10, y(single.line) - 5)} fontSize="10.5" fontWeight="700" fill="var(--clay)">
            {single.lineLabel}
          </text>
        </>
      ) : null}
      {data.map(([a, b], i) => {
        const x = group * i + group / 2;
        const op = i === highlight ? 1 : 0.5;
        return (
          <g key={i}>
            {single ? (
              <rect x={x - bw / 2} y={y(a)} width={bw} height={Math.max(0, H - 18 - y(a))} rx="5" fill="var(--teal)" opacity={op} />
            ) : (
              <>
                <rect x={x - bw - 2} y={y(a)} width={bw} height={Math.max(0, H - 18 - y(a))} rx="4" fill="var(--teal)" opacity={op} />
                <rect x={x + 2} y={y(b)} width={bw} height={Math.max(0, H - 18 - y(b))} rx="4" fill="var(--orange-bright)" opacity={op} />
              </>
            )}
            <text x={x} y={H - 3} textAnchor="middle" fontSize="11" fontWeight={i === highlight ? 700 : 500} fill={i === highlight ? 'var(--ink)' : 'var(--muted)'}>
              {labels[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function Donut({ parts, size = 170, width = 26, children }: { parts: { value: number; color: string }[]; size?: number; width?: number; children?: ReactNode }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const r = (size - width) / 2;
  const c = 2 * Math.PI * r;
  let off = 0;
  return (
    <span className="ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sand)" strokeWidth={width} />
        {total > 0 &&
          parts
            .filter((p) => p.value > 0)
            .map((p, i) => {
              const len = (p.value / total) * c;
              const el = <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={width} strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-off} transform={`rotate(-90 ${size / 2} ${size / 2})`} />;
              off += len;
              return el;
            })}
      </svg>
      <span className="ring-center">{children}</span>
    </span>
  );
}

export function Legend() {
  return (
    <span className="legend">
      <span>
        <i style={{ background: 'var(--teal)' }} />
        Income
      </span>
      <span>
        <i style={{ background: 'var(--orange-bright)' }} />
        Spent
      </span>
    </span>
  );
}
