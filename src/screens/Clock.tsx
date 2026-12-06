import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Bubbles } from '../components/Loader';
import { BackButton, Empty, Lightbox, Spinner } from '../components/ui';
import { CLOCK_WINDOW_MS, postShot, reactShot, todayKey, watchClockDay, watchClockStats, watchMyShot, watchShots, type Capture, type ClockDay, type ClockStats, type Shot } from '../data/clock';
import { errorText } from '../data/util';
import { lockScroll } from '../lib/scrollLock';
import { reactionEmoji, reactionLabel, type ReactionKind } from '../lib/catalog';
import { Pop, useHoldReact } from '../components/ReactionBar';


function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

function useToday(): { date: string; day: ClockDay | null | undefined } {
  const [date, setDate] = useState(todayKey());
  const [day, setDay] = useState<ClockDay | null | undefined>(undefined);
  useEffect(() => {
    const t = window.setInterval(() => setDate(todayKey()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => watchClockDay(date, setDay), [date]);
  return { date, day };
}

function left(now: number, at: number): string {
  const ms = at + CLOCK_WINDOW_MS - now;
  if (ms <= 0) return `${Math.max(1, Math.round(-ms / 60000))} min late`;
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Feed card: shows only once today's moment has happened. */
export function ClockCard() {
  const me = useMe();
  const now = useNow(1000);
  const { date, day } = useToday();
  const [mine, setMine] = useState<Shot | null | undefined>(undefined);
  useEffect(() => watchMyShot(date, me.uid, setMine), [date, me.uid]);
  if (!day || !day.at || day.at > now || mine === undefined) return null;
  const open = now < day.at + CLOCK_WINDOW_MS;
  if (mine) {
    return (
      <Link to="/clock" className="clock-card done">
        <img src={mine.back.url} alt="" />
        <span className="grow">
          <b style={{ display: 'block' }}>Memoo o'clock</b>
          <span className="small">See what everyone was doing today</span>
        </span>
        <Icon name="chevron" size={18} />
      </Link>
    );
  }
  return (
    <Link to="/clock/camera" className={`clock-card${open ? ' live' : ''}`}>
      <span className="clock-icon">
        <Icon name="clock" size={22} />
      </span>
      <span className="grow">
        <b style={{ display: 'block', fontSize: 16 }}>{open ? "It's Memoo o'clock!" : "You missed Memoo o'clock"}</b>
        <span className="small">{open ? 'Show what you are doing right now. No filters, no retakes.' : 'Post yours anyway: it gets a little "late" tag.'}</span>
      </span>
      <span className="clock-timer">{open ? left(now, day.at) : 'Post'}</span>
    </Link>
  );
}

/* Camera */

async function grab(video: HTMLVideoElement, mirror: boolean): Promise<Capture> {
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 960;
  const scale = Math.min(1, 1600 / Math.max(vw, vh));
  const w = Math.round(vw * scale);
  const h = Math.round(vh * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, w, h);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not take the photo'))), 'image/jpeg', 0.86));
  return { blob, width: w, height: h };
}

async function fileToCapture(f: File): Promise<Capture> {
  const bmp = await createImageBitmap(f).catch(() => null);
  if (!bmp) return { blob: f, width: 0, height: 0 };
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? f), 'image/jpeg', 0.86));
  return { blob, width: w, height: h };
}

type Phase = 'starting' | 'back' | 'front' | 'preview' | 'posting' | 'fallback';

export function ClockCamera() {
  const me = useMe();
  const { toast } = useApp();
  const nav = useNavigate();
  const now = useNow(1000);
  const { date, day } = useToday();
  const [mine, setMine] = useState<Shot | null | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>('starting');
  const [back, setBack] = useState<Capture | null>(null);
  const [front, setFront] = useState<Capture | null>(null);
  const [count, setCount] = useState(3);
  const [swap, setSwap] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const backInput = useRef<HTMLInputElement>(null);
  const frontInput = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => watchMyShot(date, me.uid, setMine), [date, me.uid]);
  useEffect(() => lockScroll(), []);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  const start = useCallback(
    async (facing: 'environment' | 'user'): Promise<boolean> => {
      stop();
      try {
        if (!navigator.mediaDevices?.getUserMedia) return false;
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => undefined);
        }
        return true;
      } catch {
        return false;
      }
    },
    [stop],
  );

  useEffect(() => {
    if (mine !== null) return;
    let alive = true;
    void start('environment').then((ok) => alive && setPhase(ok ? 'back' : 'fallback'));
    return () => {
      alive = false;
      stop();
    };
  }, [mine, start, stop]);

  useEffect(
    () => () => {
      urls.current.forEach((u) => URL.revokeObjectURL(u));
    },
    [],
  );

  const shootBack = async () => {
    if (!video.current) return;
    try {
      setBack(await grab(video.current, false));
      const ok = await start('user');
      if (!ok) return setPhase('preview');
      setCount(3);
      setPhase('front');
    } catch (e) {
      toast(errorText(e));
    }
  };

  // Selfie: a short countdown, then it takes itself.
  useEffect(() => {
    if (phase !== 'front') return;
    if (count <= 0) {
      if (video.current) void grab(video.current, true).then((c) => setFront(c)).catch(() => undefined).finally(() => (stop(), setPhase('preview')));
      return;
    }
    const t = window.setTimeout(() => setCount((c) => c - 1), 900);
    return () => window.clearTimeout(t);
  }, [phase, count, stop]);

  const post = async () => {
    if (!back || !day) return;
    setPhase('posting');
    try {
      await postShot(date, me.uid, day.at, back, front);
      nav('/clock', { replace: true });
    } catch (e) {
      toast(errorText(e));
      setPhase('preview');
    }
  };

  const src = (c: Capture | null) => {
    if (!c) return '';
    const u = URL.createObjectURL(c.blob);
    urls.current.push(u);
    return u;
  };
  const [backUrl, setBackUrl] = useState('');
  const [frontUrl, setFrontUrl] = useState('');
  useEffect(() => setBackUrl(src(back)), [back]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setFrontUrl(src(front)), [front]); // eslint-disable-line react-hooks/exhaustive-deps

  if (day === undefined || mine === undefined) return <Spinner />;
  if (!day || day.at > now) {
    return (
      <main className="screen no-nav">
        <header className="topbar">
          <BackButton to="/" />
          <h1>Memoo o'clock</h1>
        </header>
        <Empty title="Not yet!">Today's Memoo o'clock has not happened yet. Keep your phone close: everyone gets the notification at the same moment.</Empty>
      </main>
    );
  }
  if (mine) {
    return (
      <main className="screen no-nav">
        <header className="topbar">
          <BackButton to="/clock" />
          <h1>Memoo o'clock</h1>
        </header>
        <Empty title="You already posted today">One photo a day, no retakes.</Empty>
      </main>
    );
  }

  const late = now > day.at + CLOCK_WINDOW_MS;
  const main = swap ? frontUrl : backUrl;
  const inset = swap ? backUrl : frontUrl;

  return (
    <main className="clock-cam" role="dialog" aria-label="Memoo o'clock camera">
      <div className="cam-top">
        <button className="cam-round" aria-label="Close" onClick={() => (stop(), nav(-1))}>
          <Icon name="close" size={20} />
        </button>
        <span className={`cam-timer${late ? ' late' : ''}`}>
          <Icon name="clock" size={17} /> {left(now, day.at)}
        </span>
        <span style={{ width: 44 }} />
      </div>
      <div className="cam-view">
        {(phase === 'back' || phase === 'front' || phase === 'starting') && <video ref={video} playsInline muted className={phase === 'front' ? 'mirror' : ''} />}
        {phase === 'front' && (
          <div className="cam-count">
            <span>Now smile!</span>
            <b>{Math.max(1, count)}</b>
          </div>
        )}
        {(phase === 'preview' || phase === 'posting') && main && (
          <>
            <img src={main} alt="Your photo" className="cam-shot" />
            {inset && (
              <button className="cam-inset" onClick={() => setSwap(!swap)} aria-label="Swap the photos">
                <img src={inset} alt="" />
              </button>
            )}
          </>
        )}
        {phase === 'fallback' && (
          <div className="cam-fallback">
            {back ? (
              <>
                <img src={backUrl} alt="" className="cam-shot" />
                <button className="btn btn-lg" style={{ background: '#fff', color: 'var(--ink)', position: 'relative' }} onClick={() => frontInput.current?.click()}>
                  <Icon name="smile" size={20} /> Add a selfie
                </button>
                <button className="btn btn-ghost" style={{ color: '#fff', position: 'relative' }} onClick={() => setPhase('preview')}>
                  Skip the selfie
                </button>
              </>
            ) : (
              <>
                <Icon name="camera" size={48} />
                <b>Take your Memoo o'clock photo</b>
                <span className="small" style={{ opacity: 0.8 }}>Your phone's camera opens. One shot, no filters.</span>
                <button className="btn btn-lg" style={{ background: '#F0743E', color: '#fff' }} onClick={() => backInput.current?.click()}>
                  <Icon name="camera" size={20} /> Open the camera
                </button>
              </>
            )}
          </div>
        )}
        {(phase === 'preview' || phase === 'back') && <span className="cam-label">{phase === 'back' ? 'Back camera, then a selfie' : 'Tap the small photo to swap'}</span>}
      </div>
      <div className="cam-bottom">
        {phase === 'back' && (
          <button className="shutter" aria-label="Take the photo" onClick={shootBack}>
            <span />
          </button>
        )}
        {(phase === 'preview' || phase === 'posting') && (
          <button className="btn btn-lg btn-block" style={{ background: '#F0743E', color: '#fff' }} disabled={phase === 'posting'} onClick={post}>
            {phase === 'posting' ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : late ? 'Post (late)' : 'Post'}
          </button>
        )}
      </div>
      <p className="cam-note">One shot. No filters, no retakes. Just real life on the floor.</p>
      <input
        ref={backInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) setBack(await fileToCapture(f));
        }}
      />
      <input
        ref={frontInput}
        type="file"
        accept="image/*"
        capture="user"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            setFront(await fileToCapture(f));
            setPhase('preview');
          }
        }}
      />
    </main>
  );
}

/* Today */

function ShotCard({ s, date, onOpen }: { s: Shot; date: string; onOpen: () => void }) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const counts = new Map<string, number>();
  Object.values(s.reactions).forEach((k) => counts.set(k, (counts.get(k) ?? 0) + 1));
  const mineR = s.reactions[me.uid] ?? null;
  const react = (k: ReactionKind | null) => reactShot(date, s.uid, me.uid, k).catch((err) => toast(errorText(err)));
  const hold = useHoldReact({ mine: mineR, onTap: () => react(mineR ? null : 'love'), onPick: (k) => react(k) });
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  return (
    <div className="shot">
      <button className="shot-img" onClick={onOpen} aria-label="Open the photo">
        <img src={s.back.url} alt="" loading="lazy" />
        {s.front && <img src={s.front.url} alt="" className="shot-front" loading="lazy" />}
        <span className="shot-who">
          <Avatar member={memberById(s.uid)} size={20} badge={false} />
          {s.uid === me.uid ? 'You' : (memberById(s.uid)?.preferredName ?? '').split(' ')[0]}
        </span>
      </button>
      <div className="shot-foot">
        <span style={{ color: s.late ? 'var(--clay)' : 'var(--teal)', fontWeight: 700 }}>{s.late ? 'Late' : 'On time'}</span>
        <button
          type="button"
          className={`shot-react${mineR ? ' on' : ''}`}
          {...hold.trigger}
          style={hold.trigger.style}
          aria-label={mineR ? `Your reaction: ${reactionLabel(mineR)}. Tap to remove, hold to change` : 'Love. Hold for more reactions'}
        >
          <Pop value={mineR}>
            <span>{top.length ? top.map(([k]) => reactionEmoji(k)).join('') : reactionEmoji('love')}</span>
          </Pop>
          {top.length > 0 && <span style={{ marginLeft: 4 }}>{Object.keys(s.reactions).length}</span>}
        </button>
      </div>
      {hold.layer}
    </div>
  );
}

export function ClockToday() {
  const me = useMe();
  const now = useNow(1000);
  const { date, day } = useToday();
  const [mine, setMine] = useState<Shot | null | undefined>(undefined);
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [stats, setStats] = useState<ClockStats | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { members } = useApp();
  useEffect(() => watchMyShot(date, me.uid, setMine), [date, me.uid]);
  useEffect(() => (mine ? watchShots(date, setShots, () => setShots([])) : undefined), [date, mine]);
  useEffect(() => watchClockStats(me.uid, setStats), [me.uid]);

  if (day === undefined || mine === undefined) return <Spinner />;
  const happened = !!day && day.at <= now;
  const list = shots ?? [];
  return (
    <main className="screen no-nav">
      <header className="topbar">
        <BackButton to="/" />
        <div className="grow">
          <h1 style={{ fontSize: 20 }}>Memoo o'clock</h1>
          <div className="small muted">{happened ? `Today at ${new Date(day!.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}${mine ? ` · ${list.length} of ${members.length} posted` : ''}` : 'Today, at a surprise time'}</div>
        </div>
        {stats && stats.streak > 0 && <span className="pill-chip" style={{ background: 'var(--clay-soft)', color: 'var(--clay-dark)' }}>🔥 {stats.streak} days</span>}
      </header>
      <div className="pad stack" style={{ gap: 10 }}>
        {!happened ? (
          <Empty title="Not yet!">Once a day, at a random moment during the shift, everyone gets the same notification and has 2 minutes to post a photo of what they are doing.</Empty>
        ) : !mine ? (
          <>
            <Link to="/clock/camera" className="clock-card live">
              <span className="clock-icon">
                <Icon name="camera" size={22} />
              </span>
              <span className="grow">
                <b style={{ display: 'block', fontSize: 16 }}>Post yours to see all</b>
                <span className="small">{now < day!.at + CLOCK_WINDOW_MS ? 'You still have time!' : 'A bit late, but still welcome.'}</span>
              </span>
              <span className="clock-timer">{now < day!.at + CLOCK_WINDOW_MS ? left(now, day!.at) : 'Post'}</span>
            </Link>
            <div className="shots-grid locked" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="shot-locked">
                  <Icon name="eye" size={22} />
                </span>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="shots-grid">
              {list.map((s) => (
                <ShotCard key={s.uid} s={s} date={date} onOpen={() => setOpen(s.back.url)} />
              ))}
            </div>
            <div className="note-dark">
              <Icon name="eye" size={14} style={{ verticalAlign: '-2px' }} /> You see everyone's photo because you posted yours. Late photos show a little "late" tag.
            </div>
          </>
        )}
        <Link to={`/clock/album/${me.uid}`} className="card row link-card">
          <Icon name="image" size={20} />
          <span className="grow" style={{ fontWeight: 700 }}>
            My Memoo o'clock album
          </span>
          <Icon name="chevron" size={18} style={{ color: 'var(--faint)' }} />
        </Link>
      </div>
      <Lightbox src={open} onClose={() => setOpen(null)} />
    </main>
  );
}

/* Album */

export function ClockAlbum() {
  const { uid = '' } = useParams();
  const me = useMe();
  const { memberById } = useApp();
  const [stats, setStats] = useState<ClockStats | null | undefined>(undefined);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => watchClockStats(uid, setStats), [uid]);
  if (stats === undefined) return <Spinner />;
  const days = new Date(month.y, month.m + 1, 0).getDate();
  const lead = new Date(month.y, month.m, 1).getDay();
  const today = todayKey();
  const key = (d: number) => `${month.y}-${String(month.m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const isMe = uid === me.uid;
  const shift = (d: number) => {
    const x = new Date(month.y, month.m + d, 1);
    setMonth({ y: x.getFullYear(), m: x.getMonth() });
  };
  return (
    <main className="screen no-nav">
      <header className="topbar">
        <BackButton to="/clock" />
        <h1 style={{ fontSize: 20 }}>{isMe ? "My Memoo o'clock" : `${memberById(uid)?.preferredName ?? ''}'s Memoo o'clock`}</h1>
      </header>
      <div className="pad stack" style={{ gap: 12 }}>
        <div className="space-stats light">
          <span>
            <b>🔥 {stats?.streak ?? 0}</b>
            <small>days in a row</small>
          </span>
          <span>
            <b>{stats?.total ?? 0}</b>
            <small>photos</small>
          </span>
          <span>
            <b>{stats && stats.total ? Math.round((stats.onTime / stats.total) * 100) : 0}%</b>
            <small>on time</small>
          </span>
        </div>
        <section className="card stack" style={{ gap: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button className="icon-btn plain" aria-label="Previous month" onClick={() => shift(-1)}>
              <Icon name="back" size={20} />
            </button>
            <b>{new Date(month.y, month.m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b>
            <button className="icon-btn plain" aria-label="Next month" onClick={() => shift(1)}>
              <Icon name="chevron" size={20} />
            </button>
          </div>
          <div className="album-grid">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
              <span key={i} className="album-dow">
                {d}
              </span>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <span key={`e${i}`} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const k = key(i + 1);
              const shot = isMe || k !== today ? stats?.days[k] : undefined;
              return shot ? (
                <button key={k} className={`album-day has${shot.late ? ' late' : ''}`} onClick={() => setOpen(shot.url)} aria-label={`Photo of ${k}`}>
                  <img src={shot.url} alt="" loading="lazy" />
                  <small>{i + 1}</small>
                </button>
              ) : (
                <span key={k} className={`album-day${k > today ? ' future' : ''}`}>
                  <small>{i + 1}</small>
                </span>
              );
            })}
          </div>
          <span className="small muted">Only the team can see these.</span>
        </section>
        {stats && stats.best > 0 && <div className="small muted" style={{ textAlign: 'center' }}>Best streak: {stats.best} days</div>}
      </div>
      <Lightbox src={open} onClose={() => setOpen(null)} />
    </main>
  );
}
