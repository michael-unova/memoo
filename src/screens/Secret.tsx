import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { useAsk } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { Bubbles } from '../components/Loader';
import { DateSheet } from '../components/Pickers';
import { BackButton, Empty, FieldLabel, Segmented, Sheet, Spinner } from '../components/ui';
import { openDirect } from '../data/chat';
import {
  canJoin,
  createSecret,
  joinSecret,
  saveGuess,
  saveWish,
  sendSecretMsg,
  setSecretStatus,
  watchGuesses,
  watchMyPair,
  watchSecret,
  watchSecrets,
  watchThread,
  watchWishes,
  type Secret,
  type SecretMsg,
  type Wish,
} from '../data/secret';
import { errorText } from '../data/util';
import { ar, isoOf, parseIso } from '../lib/money';
import { THEMES, THEME_ORDER, circleOrder, themeOf, type SecretMode, type SecretTheme, type ThemeInfo } from '../lib/secret';
import { addDaysIso } from '../lib/space';
import { lockScroll } from '../lib/scrollLock';

export function ThemeIcon({ t, size = 56 }: { t: ThemeInfo; size?: number }) {
  const a = t.accent;
  const red = '#C0262D';
  if (t.icon === 'heart')
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 56S8 41 8 23a12 12 0 0124-5 12 12 0 0124 5c0 18-24 33-24 33z" fill="#E11D48" />
        <path d="M22 20a6 6 0 00-6 6" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.7" />
      </svg>
    );
  if (t.icon === 'flower')
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        {[0, 72, 144, 216, 288].map((r) => (
          <ellipse key={r} cx="32" cy="18" rx="9" ry="13" fill="#EC4899" transform={`rotate(${r} 32 30)`} />
        ))}
        <circle cx="32" cy="30" r="8" fill="#FCD34D" />
        <path d="M32 40v18" stroke="#16A34A" strokeWidth="4" strokeLinecap="round" />
      </svg>
    );
  if (t.icon === 'egg')
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <ellipse cx="32" cy="36" rx="18" ry="23" fill="#A78BFA" />
        <path d="M15 32c6-4 11 4 17 0s11-4 17 0" stroke="#FDE68A" strokeWidth="4" fill="none" />
        <path d="M15 44c6-4 11 4 17 0s11-4 17 0" stroke="#F9A8D4" strokeWidth="4" fill="none" />
      </svg>
    );
  if (t.icon === 'flag')
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <rect x="8" y="14" width="16" height="36" fill="#fff" />
        <rect x="24" y="14" width="32" height="18" fill="#DC2626" />
        <rect x="24" y="32" width="32" height="18" fill="#16A34A" />
        <rect x="8" y="14" width="48" height="36" fill="none" stroke="rgba(0,0,0,0.2)" />
      </svg>
    );
  if (t.icon === 'star')
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 6l7.6 16 17.4 2-13 12 3.6 17.4L32 44.6 16.4 53.4 20 36 7 24l17.4-2z" fill={a} />
        <path d="M24 40c4 4 12 4 16 0" stroke="#042F2E" strokeWidth="3" strokeLinecap="round" fill="none" />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="8" y="26" width="48" height="32" rx="5" fill={red} />
      <rect x="5" y="17" width="54" height="12" rx="4" fill={red} stroke="#fff" strokeWidth="1.5" />
      <rect x="28" y="17" width="8" height="41" fill={t.id === 'santa' ? '#E0A81E' : a} />
      <path d="M32 17c-6-11-17-9-14-2 2 4 10 2 14 2zM32 17c6-11 17-9 14-2-2 4-10 2-14 2z" fill={t.id === 'santa' ? '#E0A81E' : a} />
    </svg>
  );
}

function Snow() {
  return (
    <span className="snow" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <i key={i} style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 100}%`, width: 3 + (i % 4), height: 3 + (i % 4) }} />
      ))}
    </span>
  );
}

const secretOf = (g: string) => (g.startsWith('secret') ? g : `secret ${g}`);

const dayLabel = (iso: string) => (iso ? parseIso(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '');

function isGiftDay(s: Secret): boolean {
  return isoOf(new Date()) >= s.giftDay;
}

/** Feed card for the secret friend games I can take part in. */
export function SecretCards() {
  const me = useMe();
  const [list, setList] = useState<Secret[]>([]);
  useEffect(() => watchSecrets(setList), []);
  const today = isoOf(new Date());
  const shown = list.filter((s) => {
    if (s.status === 'cancelled') return false;
    const involved = s.members.includes(me.uid) || canJoin(s, me.uid);
    if (!involved) return false;
    if (s.status === 'revealed') return addDaysIso(s.giftDay, 3) >= today && s.members.includes(me.uid);
    return true;
  });
  if (!shown.length) return null;
  return (
    <>
      {shown.slice(0, 2).map((s) => (
        <SecretCard key={s.id} s={s} />
      ))}
    </>
  );
}

function SecretCard({ s }: { s: Secret }) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const t = themeOf(s.theme);
  const joined = s.members.includes(me.uid);
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => (s.status === 'drawn' && joined ? watchMyPair(s.id, me.uid, setTo) : undefined), [s.id, s.status, joined, me.uid]);
  const name = (u: string) => (u === me.uid ? 'You' : memberById(u)?.preferredName ?? 'Someone');
  let line = '';
  let cta = 'Open';
  if (s.status === 'open') {
    line = joined ? `You're in · names drawn on ${dayLabel(s.joinUntil)}` : `${s.members.length} joined · names drawn on ${dayLabel(s.joinUntil)}`;
    cta = joined ? 'My wish list' : 'Join';
  } else if (s.status === 'drawing') line = 'Drawing the names…';
  else if (s.status === 'drawn' || s.status === 'revealing') {
    line = isGiftDay(s) ? 'Gift day! Guess who your secret friend was.' : to ? `You're the ${t.giver} of ${name(to)} · ${dayLabel(s.giftDay)}` : `${dayLabel(s.giftDay)}`;
    cta = isGiftDay(s) ? 'Guess' : 'Open';
  } else if (s.status === 'revealed') {
    line = 'Everyone knows now. See the big reveal!';
    cta = 'See it';
  }
  return (
    <div className="secret-card" style={{ background: t.bg }}>
      {s.theme === 'santa' && <Snow />}
      <span className="secret-kicker" style={{ color: t.accent }}>
        {t.name.toUpperCase()}
        {s.groupName ? ` · ${s.groupName.toUpperCase()}` : ''}
      </span>
      <Link to={`/secret/${s.id}`} className="row secret-head">
        <ThemeIcon t={t} size={54} />
        <span className="grow" style={{ minWidth: 0 }}>
          <b className="secret-title">{s.status === 'open' && !joined ? `${name(s.organiserId)} started ${s.title}!` : s.title}</b>
          <span className="secret-sub">{s.mode === 'gift' ? `Budget ${ar(s.budget)} · ` : 'No money, kind acts · '}gift day {dayLabel(s.giftDay)}</span>
        </span>
      </Link>
      <span className="row" style={{ gap: 8, position: 'relative' }}>
        <span className="faces">
          {s.members.slice(0, 5).map((u) => (
            <span key={u}>
              <Avatar member={memberById(u)} size={28} badge={false} />
            </span>
          ))}
        </span>
        <span className="secret-sub grow">{line}</span>
      </span>
      <span className="row" style={{ gap: 8, position: 'relative' }}>
        {s.status === 'open' && !joined ? (
          <button className="btn grow" style={{ background: t.accent, color: t.onAccent }} onClick={() => joinSecret(s.id, me.uid, true).then(() => toast(`You joined ${s.title}`)).catch((e) => toast(errorText(e)))}>
            Join
          </button>
        ) : (
          <Link to={`/secret/${s.id}`} className="btn grow" style={{ background: t.accent, color: t.onAccent }}>
            {cta}
          </Link>
        )}
        <Link to={`/secret/${s.id}`} className="btn grow" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff' }}>
          How it works
        </Link>
      </span>
    </div>
  );
}

/* Start one */

export function NewSecretSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useMe();
  const { conversations, toast } = useApp();
  const nav = useNavigate();
  const today = isoOf(new Date());
  const [theme, setTheme] = useState<SecretTheme>('santa');
  const [title, setTitle] = useState(THEMES.santa.name);
  const [group, setGroup] = useState<string>('all');
  const [mode, setMode] = useState<SecretMode>('gift');
  const [budget, setBudget] = useState(10000);
  const [joinUntil, setJoinUntil] = useState(addDaysIso(today, 7));
  const [giftDay, setGiftDay] = useState(addDaysIso(today, 13));
  const [picking, setPicking] = useState<'join' | 'gift' | null>(null);
  const [busy, setBusy] = useState(false);
  const groups = conversations.filter((c) => c.type === 'group');

  useEffect(() => {
    if (!open) return;
    setBusy(false);
  }, [open]);

  const pickTheme = (id: SecretTheme) => {
    const t = THEMES[id];
    setTheme(id);
    setTitle(t.name);
    setMode(t.mode);
    setBudget(t.budget || 10000);
  };

  const create = async () => {
    setBusy(true);
    try {
      const g = groups.find((c) => c.id === group);
      const id = await createSecret(me.uid, { theme, title, invited: g ? g.members : [], groupName: g?.name ?? '', mode, budget, joinUntil, giftDay });
      onClose();
      nav(`/secret/${id}`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const t = THEMES[theme];
  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title="Secret friend">
      <div className="stack" style={{ gap: 12 }}>
        <div className="secret-explain" style={{ background: t.soft, color: t.softText }}>
          <ThemeIcon t={t} size={40} />
          <span>
            <b>{mode === 'gift' ? 'Everyone gives one gift and gets one.' : 'Everyone secretly does nice things for one colleague.'}</b> Memoo draws the names in secret.
          </span>
        </div>
        <FieldLabel>EVENT</FieldLabel>
        <div className="theme-grid">
          {THEME_ORDER.map((id) => {
            const x = THEMES[id];
            return (
              <button key={id} className={`theme-pick${theme === id ? ' on' : ''}`} onClick={() => pickTheme(id)} aria-pressed={theme === id}>
                <span className="theme-dot" style={{ background: x.bg }}>
                  <ThemeIcon t={x} size={26} />
                </span>
                <b>{x.name}</b>
                <small>{x.when}</small>
              </button>
            );
          })}
        </div>
        <input className="input" aria-label="Name" maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} />
        <FieldLabel>WHO CAN JOIN</FieldLabel>
        <div className="chip-wrap">
          <button className={`chip${group === 'all' ? ' active' : ''}`} onClick={() => setGroup('all')}>
            Everyone on Memoo
          </button>
          {groups.slice(0, 8).map((g) => (
            <button key={g.id} className={`chip${group === g.id ? ' active' : ''}`} onClick={() => setGroup(g.id)}>
              <Icon name="users" size={15} /> {g.name}
            </button>
          ))}
        </div>
        <FieldLabel>WHAT PEOPLE GIVE</FieldLabel>
        <Segmented
          label="What people give"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'gift', label: <span className="seg-2">A gift<small>with a budget</small></span> },
            { value: 'kind', label: <span className="seg-2">Kind acts<small>no money</small></span> },
          ]}
        />
        {mode === 'gift' && (
          <div className="chip-wrap">
            {[5000, 10000, 20000, 50000].map((b) => (
              <button key={b} className={`chip${budget === b ? ' active' : ''}`} onClick={() => setBudget(b)}>
                {ar(b)}
              </button>
            ))}
          </div>
        )}
        <div className="row" style={{ gap: 8 }}>
          <button className="input grow" style={{ textAlign: 'left' }} onClick={() => setPicking('join')}>
            <span className="small muted" style={{ display: 'block', lineHeight: 1.1 }}>
              Join until
            </span>
            <b>{dayLabel(joinUntil)}</b>
          </button>
          <button className="input grow" style={{ textAlign: 'left' }} onClick={() => setPicking('gift')}>
            <span className="small muted" style={{ display: 'block', lineHeight: 1.1 }}>
              {mode === 'gift' ? 'Gift day' : 'Reveal day'}
            </span>
            <b>{dayLabel(giftDay)}</b>
          </button>
        </div>
        <span className="small muted">Names are drawn on the evening of the last day to join. Nobody gets themselves, and nobody, not even you, can see who got whom.</span>
        <button className="btn btn-lg btn-block" style={{ background: t.id === 'santa' ? '#C0262D' : t.softText, color: '#fff' }} disabled={busy} onClick={create}>
          {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : `Start ${title || t.name}`}
        </button>
      </div>
      <DateSheet
        open={picking !== null}
        title={picking === 'join' ? 'Last day to join' : 'Gift day'}
        value={picking === 'join' ? joinUntil : giftDay}
        min={picking === 'join' ? today : joinUntil}
        onClose={() => setPicking(null)}
        onPick={(v) => {
          if (picking === 'join') {
            setJoinUntil(v);
            if (giftDay < v) setGiftDay(addDaysIso(v, 3));
          } else setGiftDay(v);
          setPicking(null);
        }}
      />
    </Sheet>
  );
}

/* The game screen */

function WishEditor({ s, wish }: { s: Secret; wish: Wish | undefined }) {
  const me = useMe();
  const { toast } = useApp();
  const [likes, setLikes] = useState<string[]>([]);
  const [avoid, setAvoid] = useState('');
  const [text, setText] = useState('');
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (dirty) return;
    setLikes(wish?.likes ?? []);
    setAvoid(wish?.avoid ?? '');
  }, [wish, dirty]);
  const save = (l = likes, a = avoid) =>
    saveWish(s.id, me.uid, { likes: l, avoid: a })
      .then(() => {
        setDirty(false);
        toast('Wish list saved');
      })
      .catch((e) => toast(errorText(e)));
  const add = () => {
    const v = text.trim();
    if (!v || likes.includes(v) || likes.length >= 10) return;
    const next = [...likes, v];
    setLikes(next);
    setText('');
    void save(next);
  };
  return (
    <section className="card stack" style={{ gap: 10 }}>
      <b>My wish list</b>
      <span className="small muted" style={{ marginTop: -6 }}>
        Your {themeOf(s.theme).giver} sees it, not your name next to it.
      </span>
      <div className="chip-wrap">
        {likes.map((l) => (
          <button key={l} className="chip active" onClick={() => (setLikes(likes.filter((x) => x !== l)), void save(likes.filter((x) => x !== l)))} aria-label={`Remove ${l}`}>
            {l} <Icon name="close" size={13} />
          </button>
        ))}
      </div>
      <div className="row" style={{ gap: 8 }}>
        <input className="input grow" placeholder="I like… (chocolate, mugs…)" aria-label="Add something you like" maxLength={40} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="icon-btn" style={{ background: 'var(--teal)', color: '#fff' }} aria-label="Add" onClick={add}>
          <Icon name="plus" size={18} />
        </button>
      </div>
      <textarea
        className="input"
        style={{ minHeight: 64, paddingTop: 10, resize: 'none' }}
        placeholder="Please no… (perfume, I am allergic)"
        aria-label="Things you would rather not get"
        maxLength={200}
        value={avoid}
        onChange={(e) => (setAvoid(e.target.value), setDirty(true))}
        onBlur={() => dirty && save()}
      />
    </section>
  );
}

const SEEN = 'memoo.secretSeen';

function DrawReveal({ s, to, wish, onClose }: { s: Secret; to: string; wish: Wish | undefined; onClose: () => void }) {
  const { memberById } = useApp();
  const nav = useNavigate();
  const t = themeOf(s.theme);
  const name = memberById(to)?.preferredName ?? 'your colleague';
  useEffect(() => lockScroll(), []);
  return (
    <div className="secret-full" style={{ background: t.bg }} role="dialog" aria-modal="true" aria-label={`You are the ${t.giver} of ${name}`}>
      {s.theme === 'santa' && <Snow />}
      <div className="secret-full-body">
        <span className="secret-kicker" style={{ color: t.accent }}>
          THE NAMES ARE DRAWN
        </span>
        <span style={{ fontSize: 16, opacity: 0.85 }}>You are the {secretOf(t.giver)} of…</span>
        <span className="pop-in" style={{ position: 'relative', margin: '10px 0 4px' }}>
          <span style={{ borderRadius: '50%', boxShadow: `0 0 0 4px ${t.accent}`, display: 'inline-flex' }}>
            <Avatar member={memberById(to)} size={120} badge={false} />
          </span>
          <span style={{ position: 'absolute', right: -16, bottom: -6 }}>
            <ThemeIcon t={t} size={56} />
          </span>
        </span>
        <b style={{ fontFamily: 'var(--display)', fontSize: 34 }}>{name}</b>
        <span style={{ fontSize: 13, opacity: 0.85 }}>Shhh… keep it secret until {dayLabel(s.giftDay)}!</span>
        <div className="secret-box">
          {s.mode === 'gift' ? (
            <>
              <b style={{ fontSize: 14 }}>{name.split(' ')[0]}'s wish list</b>
              {wish?.likes.length ? (
                <span className="chip-wrap">
                  {wish.likes.map((l) => (
                    <span key={l} className="glass-chip">
                      {l}
                    </span>
                  ))}
                </span>
              ) : (
                <span style={{ fontSize: 12, opacity: 0.8 }}>No wish list yet. Ask them a secret question!</span>
              )}
              {wish?.avoid && <span style={{ fontSize: 12, opacity: 0.85 }}>"{wish.avoid}"</span>}
              <span style={{ fontSize: 12, color: t.accent, fontWeight: 700 }}>Budget: {ar(s.budget)}</span>
            </>
          ) : (
            <>
              <b style={{ fontSize: 14 }}>Your mission</b>
              <span style={{ fontSize: 13, opacity: 0.9 }}>Do one kind thing for {name.split(' ')[0]} every day: a compliment, a coffee, a helpful note. Don't get caught!</span>
            </>
          )}
        </div>
        <div className="secret-actions">
          <button className="btn btn-lg btn-block" style={{ background: t.accent, color: t.onAccent }} onClick={() => (onClose(), nav(`/secret/${s.id}/chat/give`))}>
            Ask {name.split(' ')[0]} a question, secretly
          </button>
          <button className="btn btn-lg btn-block" style={{ background: 'transparent', color: '#fff' }} onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}

export function SecretScreen() {
  const { id = '' } = useParams();
  const me = useMe();
  const { memberById, toast } = useApp();
  const ask = useAsk();
  const nav = useNavigate();
  const [s, setS] = useState<Secret | null | undefined>(undefined);
  const [to, setTo] = useState<string | null>(null);
  const [wishes, setWishes] = useState<Record<string, Wish>>({});
  const [guesses, setGuesses] = useState<Record<string, string>>({});
  const [pick, setPick] = useState<string | null>(null);
  const [reveal, setReveal] = useState(false);
  useEffect(() => watchSecret(id, setS), [id]);
  const joined = !!s && s.members.includes(me.uid);
  useEffect(() => (s && joined && (s.status === 'drawn' || s.status === 'revealing' || s.status === 'revealed') ? watchMyPair(id, me.uid, setTo) : undefined), [id, me.uid, s?.status, joined, s]);
  useEffect(() => (joined ? watchWishes(id, setWishes) : undefined), [id, joined]);
  useEffect(() => (joined && s && s.status !== 'open' ? watchGuesses(id, setGuesses) : undefined), [id, joined, s]);
  useEffect(() => {
    if (!to || !s || s.status !== 'drawn') return;
    try {
      const seen = JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[];
      if (!seen.includes(s.id)) {
        setReveal(true);
        localStorage.setItem(SEEN, JSON.stringify([...seen, s.id].slice(-20)));
      }
    } catch {
      // private mode: no first-time animation
    }
  }, [to, s]);

  if (s === undefined) return <Spinner text="Opening" />;
  if (s === null)
    return (
      <main className="screen no-nav">
        <header className="topbar">
          <BackButton to="/" />
          <h1>Secret friend</h1>
        </header>
        <Empty title="This game no longer exists" />
      </main>
    );

  const t = themeOf(s.theme);
  const name = (u: string) => (u === me.uid ? 'You' : memberById(u)?.preferredName ?? 'Someone');
  const organiser = s.organiserId === me.uid;
  const giftDay = isGiftDay(s);
  const myGuess = guesses[me.uid];
  const mySanta = s.reveal.find((p) => p.to === me.uid)?.from;
  const order = circleOrder(s.reveal);

  return (
    <main className="screen no-nav">
      <header className="topbar">
        <BackButton to="/" />
        <div className="grow">
          <h1 style={{ fontSize: 19 }}>{s.title}</h1>
          <div className="small muted ellipsis">
            {s.groupName || 'Everyone'} · {s.mode === 'gift' ? ar(s.budget) : 'kind acts'} · {dayLabel(s.giftDay)}
          </div>
        </div>
      </header>
      <div className="pad stack" style={{ gap: 12 }}>
        {s.status === 'revealed' ? (
          <div className="secret-hero" style={{ background: t.bg }}>
            {s.theme === 'santa' && <Snow />}
            <span className="secret-kicker" style={{ color: t.accent }}>
              THE BIG REVEAL
            </span>
            {joined && mySanta && <b className="secret-big">Your {t.giver} was {name(mySanta)}!</b>}
            {joined && mySanta && myGuess && (
              <span className="glass-chip" style={{ background: myGuess === mySanta ? t.accent : 'rgba(255,255,255,0.15)', color: myGuess === mySanta ? t.onAccent : '#fff' }}>
                {myGuess === mySanta ? 'You guessed right 🎉' : `You guessed ${name(myGuess)}`}
              </span>
            )}
            <Circle order={order} t={t} highlight={[me.uid, mySanta ?? '']} />
            <span className="secret-sub" style={{ textAlign: 'center' }}>
              Each arrow goes from a {t.giver} to the person they gave to. {Object.entries(guesses).filter(([u, g]) => s.reveal.find((p) => p.to === u)?.from === g).length} people guessed right.
            </span>
            {joined && mySanta && (
              <button className="btn btn-block" style={{ background: t.accent, color: t.onAccent }} onClick={() => openDirect(me.uid, mySanta).then((cid) => nav(`/chats/${cid}`)).catch((e) => toast(errorText(e)))}>
                Thank {name(mySanta).split(' ')[0]}
              </button>
            )}
          </div>
        ) : (
          <div className="secret-hero" style={{ background: t.bg }}>
            {s.theme === 'santa' && <Snow />}
            <span className="row" style={{ gap: 12, position: 'relative' }}>
              <ThemeIcon t={t} size={60} />
              <span className="grow">
                <b className="secret-title">{s.title}</b>
                <span className="secret-sub" style={{ display: 'block' }}>
                  Started by {name(s.organiserId)} · {s.members.length} {s.members.length === 1 ? 'person' : 'people'} in
                </span>
              </span>
            </span>
            {(s.status === 'drawn' || s.status === 'revealing') && joined && to && (
              <button className="secret-mine" onClick={() => setReveal(true)}>
                <Avatar member={memberById(to)} size={44} badge={false} />
                <span className="grow" style={{ textAlign: 'left' }}>
                  <span style={{ fontSize: 12, opacity: 0.8, display: 'block' }}>You are the {secretOf(t.giver)} of</span>
                  <b style={{ fontSize: 17 }}>{name(to)}</b>
                </span>
                <Icon name="chevron" size={18} />
              </button>
            )}
            {s.status === 'open' && (
              <span className="secret-sub" style={{ position: 'relative' }}>
                Join until {dayLabel(s.joinUntil)}. The names are drawn that evening.
              </span>
            )}
            {s.status === 'drawing' && <span className="secret-sub" style={{ position: 'relative' }}>Drawing the names… everyone gets a notification in a moment.</span>}
            {s.error && <span className="glass-chip">{s.error}</span>}
          </div>
        )}

        {s.status === 'open' && (
          <>
            <div className="row" style={{ gap: 8 }}>
              {canJoin(s, me.uid) && !joined && (
                <button className="btn btn-primary btn-lg grow" onClick={() => joinSecret(s.id, me.uid, true).catch((e) => toast(errorText(e)))}>
                  Join
                </button>
              )}
              {joined && !organiser && (
                <button className="btn btn-ghost grow" onClick={async () => (await ask('Leave this game?', 'Leave')) && joinSecret(s.id, me.uid, false).catch((e) => toast(errorText(e)))}>
                  Leave
                </button>
              )}
            </div>
            {!canJoin(s, me.uid) && !joined && <div className="card small muted">This one is for {s.groupName || 'invited people'} only.</div>}
            {joined && s.mode === 'gift' && <WishEditor s={s} wish={wishes[me.uid]} />}
            <HowItWorks t={t} mode={s.mode} />
          </>
        )}

        {(s.status === 'drawn' || s.status === 'revealing') && joined && (
          <>
            <div className="row" style={{ gap: 8 }}>
              <Link to={`/secret/${s.id}/chat/give`} className="btn grow secret-link">
                <Icon name="chat" size={17} /> Ask {to ? name(to).split(' ')[0] : 'them'} secretly
              </Link>
              <Link to={`/secret/${s.id}/chat/mine`} className="btn grow secret-link">
                <Icon name="gift" size={17} /> My {t.giver}
              </Link>
            </div>
            {giftDay ? (
              <section className="card stack" style={{ gap: 10 }}>
                <b style={{ fontSize: 16 }}>Who was your {t.giver}?</b>
                <span className="small muted" style={{ marginTop: -6 }}>
                  Everyone's {t.giver} is revealed at 17:00{organiser ? ', or when you reveal it' : ''}.
                </span>
                <div className="guess-grid">
                  {s.members
                    .filter((u) => u !== me.uid)
                    .map((u) => {
                      const on = (pick ?? myGuess) === u;
                      return (
                        <button key={u} className={`guess${on ? ' on' : ''}`} style={on ? ({ ['--gc' as string]: t.softText } as CSSProperties) : undefined} onClick={() => setPick(u)} aria-pressed={on}>
                          <Avatar member={memberById(u)} size={44} badge={false} />
                          <span className="ellipsis">{name(u).split(' ')[0]}</span>
                        </button>
                      );
                    })}
                </div>
                {Object.keys(guesses).length > 0 && (
                  <div className="stack" style={{ gap: 6 }}>
                    <b className="small">The team's guesses so far</b>
                    {Object.entries(guesses)
                      .filter(([u]) => u !== me.uid)
                      .slice(0, 6)
                      .map(([u, g]) => (
                        <span key={u} className="row small" style={{ gap: 8 }}>
                          <Avatar member={memberById(u)} size={24} badge={false} /> {name(u).split(' ')[0]} thinks it's <b>{g === me.uid ? 'you 👀' : name(g)}</b>
                        </span>
                      ))}
                  </div>
                )}
                <button className="btn btn-lg btn-block" style={{ background: t.softText, color: '#fff' }} disabled={!pick || pick === myGuess} onClick={() => pick && saveGuess(s.id, me.uid, pick).then(() => (setPick(null), toast('Guess saved'))).catch((e) => toast(errorText(e)))}>
                  {myGuess && !pick ? `Your guess: ${name(myGuess)}` : pick ? `Lock my guess: ${name(pick)}` : 'Pick someone'}
                </button>
              </section>
            ) : (
              <div className="card small muted">On {dayLabel(s.giftDay)}, {s.mode === 'gift' ? 'bring your wrapped gift' : 'keep being kind'}, then guess who your {t.giver} was here.</div>
            )}
          </>
        )}

        <section className="card stack" style={{ gap: 8 }}>
          <b>
            {s.members.length} {s.members.length === 1 ? 'person' : 'people'} in
          </b>
          <div className="faces wrap">
            {s.members.map((u) => (
              <span key={u} className="face-name">
                <Avatar member={memberById(u)} size={40} badge={false} />
                <small className="ellipsis">{name(u).split(' ')[0]}</small>
              </span>
            ))}
          </div>
        </section>

        {organiser && s.status === 'open' && (
          <div className="stack" style={{ gap: 8 }}>
            <button
              className="btn btn-dark btn-lg btn-block"
              disabled={s.members.length < 3}
              onClick={async () => (await ask('Draw the names now?', 'Draw now', 'Nobody can join after the draw.')) && setSecretStatus(s.id, 'drawing').catch((e) => toast(errorText(e)))}
            >
              {s.members.length < 3 ? 'At least 3 people are needed to draw' : 'Draw the names now'}
            </button>
            <button className="btn btn-danger btn-block" onClick={async () => (await ask('Cancel this game for everyone?', 'Cancel game')) && setSecretStatus(s.id, 'cancelled').then(() => nav('/')).catch((e) => toast(errorText(e)))}>
              Cancel
            </button>
          </div>
        )}
        {organiser && s.status === 'drawn' && giftDay && (
          <button className="btn btn-dark btn-lg btn-block" onClick={async () => (await ask('Reveal everyone now?', 'Reveal now')) && setSecretStatus(s.id, 'revealing').catch((e) => toast(errorText(e)))}>
            Reveal everyone now
          </button>
        )}
      </div>
      {reveal && to && <DrawReveal s={s} to={to} wish={wishes[to]} onClose={() => setReveal(false)} />}
    </main>
  );
}

function HowItWorks({ t, mode }: { t: ThemeInfo; mode: SecretMode }) {
  const steps =
    mode === 'gift'
      ? ['Join and write a short wish list.', 'Memoo draws the names in secret: you get one person.', `Ask them questions anonymously as their ${t.giver}.`, 'On gift day, give your gift and guess who your own giver was.', 'At 17:00, everyone is revealed.']
      : ['Join the game.', 'Memoo draws the names in secret: you get one person.', 'Do one kind thing for them every day without getting caught.', 'On the last day, guess who your secret friend was.', 'At 17:00, everyone is revealed.'];
  return (
    <section className="card stack" style={{ gap: 8 }}>
      <b>How it works</b>
      {steps.map((x, i) => (
        <span key={i} className="row small" style={{ gap: 10, alignItems: 'flex-start' }}>
          <span className="step-n" style={{ width: 24, height: 24, fontSize: 12 }}>
            {i + 1}
          </span>
          <span style={{ paddingTop: 3 }}>{x}</span>
        </span>
      ))}
    </section>
  );
}

function Circle({ order, t, highlight }: { order: string[]; t: ThemeInfo; highlight: string[] }) {
  const { memberById } = useApp();
  const me = useMe();
  const n = order.length;
  const size = 320;
  const R = n > 10 ? 130 : 118;
  const c = size / 2;
  const av = n > 10 ? 38 : 48;
  const pos = order.map((_, i) => ({ x: c + R * Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / n), y: c + R * Math.sin(-Math.PI / 2 + (i * 2 * Math.PI) / n) }));
  return (
    <div className="circle-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true" style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <marker id="sarrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0 0L10 5 0 10z" fill={t.accent} />
          </marker>
        </defs>
        {pos.map((p, i) => {
          const q = pos[(i + 1) % n];
          const dx = q.x - p.x;
          const dy = q.y - p.y;
          const L = Math.hypot(dx, dy) || 1;
          const k = av / 2 + 6;
          return <line key={i} x1={p.x + (dx / L) * k} y1={p.y + (dy / L) * k} x2={q.x - (dx / L) * (k + 4)} y2={q.y - (dy / L) * (k + 4)} stroke={t.accent} strokeWidth={2.5} strokeDasharray="6 4" markerEnd="url(#sarrow)" />;
        })}
      </svg>
      {order.map((u, i) => (
        <span key={u} className="circle-node" style={{ left: pos[i].x - 30, top: pos[i].y - av / 2 - 2 }}>
          <span style={{ borderRadius: '50%', boxShadow: highlight.includes(u) ? `0 0 0 3px ${t.accent}` : undefined, display: 'inline-flex' }}>
            <Avatar member={memberById(u)} size={av} badge={false} />
          </span>
          <small>{u === me.uid ? 'You' : (memberById(u)?.preferredName ?? '').split(' ')[0]}</small>
        </span>
      ))}
      <span style={{ position: 'absolute', left: c - 32, top: c - 32 }}>
        <ThemeIcon t={t} size={64} />
      </span>
    </div>
  );
}

/* Anonymous chat */

export function SecretChat() {
  const { id = '', mode = 'give' } = useParams();
  const me = useMe();
  const { memberById, toast } = useApp();
  const nav = useNavigate();
  const [s, setS] = useState<Secret | null | undefined>(undefined);
  const [to, setTo] = useState<string | null | undefined>(undefined);
  const [msgs, setMsgs] = useState<SecretMsg[]>([]);
  const [text, setText] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => watchSecret(id, setS), [id]);
  useEffect(() => watchMyPair(id, me.uid, setTo), [id, me.uid]);
  const giving = mode === 'give';
  const receiver = giving ? to : me.uid;
  useEffect(() => (receiver ? watchThread(id, receiver, setMsgs) : undefined), [id, receiver]);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [msgs.length]);
  const t = useMemo(() => themeOf(s?.theme ?? 'custom'), [s?.theme]);

  if (s === undefined || to === undefined) return <Spinner />;
  if (!s || !to) {
    return (
      <main className="screen no-nav">
        <header className="topbar">
          <BackButton to={`/secret/${id}`} />
          <h1>Secret chat</h1>
        </header>
        <Empty title="The names are not drawn yet">The chats open once Memoo has drawn the names.</Empty>
      </main>
    );
  }
  const otherName = giving ? memberById(to)?.preferredName ?? 'your person' : `Your ${t.giver}`;
  const send = () => {
    const v = text.trim();
    if (!v || !receiver) return;
    setText('');
    sendSecretMsg(id, receiver, giving ? 'santa' : 'friend', v).catch((e) => toast(errorText(e)));
  };
  const mine = (m: SecretMsg) => (giving ? m.from === 'santa' : m.from === 'friend');

  return (
    <main className="screen no-nav secret-chat">
      <header className="topbar">
        <BackButton to={`/secret/${id}`} />
        <div className="grow">
          <h1 style={{ fontSize: 19 }}>{s.title}</h1>
          <div className="small muted">Gift day {dayLabel(s.giftDay)}</div>
        </div>
      </header>
      <div className="pad stack" style={{ gap: 10, paddingBottom: 0 }}>
        <Segmented
          label="Chats"
          small
          value={giving ? 'give' : 'mine'}
          onChange={(v) => nav(`/secret/${id}/chat/${v}`, { replace: true })}
          options={[
            { value: 'give', label: `To ${memberById(to)?.preferredName.split(' ')[0] ?? 'them'}` },
            { value: 'mine', label: `My ${t.giver}` },
          ]}
        />
        <div className="anon-note" style={{ background: t.soft, color: t.softText }}>
          <Icon name="eye" size={16} />
          <span>{giving ? `${otherName.split(' ')[0]} sees you as "Your ${t.giver}". Your name stays hidden.` : `Your ${t.giver} knows who you are. You don't know who they are… yet.`}</span>
        </div>
      </div>
      <div ref={box} className="secret-msgs">
        {msgs.length === 0 && <span className="small muted" style={{ textAlign: 'center', padding: 20 }}>{giving ? `Ask ${otherName.split(' ')[0]} something to find the perfect ${s.mode === 'gift' ? 'gift' : 'surprise'}.` : `No message from your ${t.giver} yet.`}</span>}
        {msgs.map((m) =>
          mine(m) ? (
            <div key={m.id} className="s-bubble mine" style={{ background: t.softText }}>
              {m.text}
            </div>
          ) : (
            <div key={m.id} className="row" style={{ gap: 8, alignItems: 'flex-end', maxWidth: '85%' }}>
              {giving ? <Avatar member={memberById(to)} size={28} badge={false} /> : <span className="anon-av" style={{ background: t.soft, color: t.softText }}>?</span>}
              <span className="s-bubble">{m.text}</span>
            </div>
          ),
        )}
      </div>
      <div className="secret-input">
        <input className="input grow" style={{ borderRadius: 24 }} placeholder={giving ? `Message as ${t.giver}…` : `Reply to your ${t.giver}…`} aria-label="Message" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} />
        <button className="icon-btn" style={{ background: t.softText, color: '#fff', width: 48, height: 48 }} aria-label="Send" onClick={send}>
          <Icon name="send" size={20} />
        </button>
      </div>
    </main>
  );
}
