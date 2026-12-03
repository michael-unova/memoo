import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { useAsk } from './Dialog';
import { Icon, PlayIcon } from './Icon';
import { Sheet } from './ui';
import { Bubbles } from './Loader';
import { useApp, useMe } from '../AppContext';
import { deleteSound, musicFromSound, uploadSound, watchSounds } from '../data/sounds';
import { clampClip, clipEnd, DEFAULT_CLIP, MIN_CLIP, parseClock } from '../lib/clip';
import { errorText } from '../data/util';
import { parseMusicLink } from '../lib/links';
import { duration } from '../lib/time';
import type { MusicRef, Sound } from '../data/types';

let playing: HTMLAudioElement | null = null;

/* One mute switch for the whole app, remembered on the phone. */
const MUTE_KEY = 'memoo.muted';
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
})();
const muteListeners = new Set<(m: boolean) => void>();
function setGlobalMute(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    // ignore
  }
  muteListeners.forEach((f) => f(m));
}
export function useMuted(): [boolean, (m: boolean) => void] {
  const [m, setM] = useState(muted);
  useEffect(() => {
    muteListeners.add(setM);
    return () => {
      muteListeners.delete(setM);
    };
  }, []);
  return [m, setGlobalMute];
}

/** Browsers only allow sound after the person has tapped somewhere in the app. */
function mayAutoplay(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ua ? ua.hasBeenActive : true;
}

/** Plays the chosen part of a song (start to end), looping, one song at a time in the whole app. */
export function useClip(music: MusicRef | null) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [on, setOn] = useState(false);
  const [progress, setProgress] = useState(0);

  const url = music?.url ?? '';
  const startAt = music?.start ?? 0;
  const endAt = music ? clipEnd(music.start, music.end) : 0;
  useEffect(() => {
    if (!url) return;
    const a = new Audio();
    a.preload = 'none';
    a.src = url;
    const len = Math.max(1, endAt - startAt);
    const onTime = () => {
      setProgress(Math.max(0, Math.min(1, (a.currentTime - startAt) / len)));
      if (a.currentTime >= endAt || a.currentTime < startAt - 1) a.currentTime = startAt;
    };
    const onEnded = () => {
      a.currentTime = startAt;
      a.play().catch(() => setOn(false));
    };
    const onPause = () => setOn(false);
    const onPlay = () => setOn(true);
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('pause', onPause);
    a.addEventListener('play', onPlay);
    a.addEventListener('ended', onEnded);
    audio.current = a;
    return () => {
      a.pause();
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('ended', onEnded);
      a.removeAttribute('src');
      if (playing === a) playing = null;
      audio.current = null;
    };
  }, [url, startAt, endAt]);

  const play = async (): Promise<boolean> => {
    const a = audio.current;
    if (!a || !music) return false;
    if (playing && playing !== a) playing.pause();
    playing = a;
    try {
      if (a.currentTime < startAt || a.currentTime >= endAt) a.currentTime = startAt;
      await a.play();
      return true;
    } catch {
      setOn(false);
      return false;
    }
  };
  const stop = () => audio.current?.pause();
  const toggle = async () => {
    if (on) stop();
    else await play();
  };
  return { on, progress, toggle, play, stop, startAt, endAt };
}

/** Song bar shown on a photo, like Instagram. Plays by itself when it is on screen, unless sound is muted. */
export function MusicBar({ music, dark = true, auto = true }: { music: MusicRef; dark?: boolean; auto?: boolean }) {
  const clip = useClip(music);
  const [isMuted, setMuted] = useMuted();
  const box = useRef<HTMLDivElement>(null);
  const visible = useRef(false);
  const userPaused = useRef(false);
  const clipRef = useRef(clip);
  clipRef.current = clip;

  useEffect(() => {
    const el = box.current;
    if (!el || !auto || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const now = entry.isIntersecting && entry.intersectionRatio >= 0.6;
        if (now === visible.current) return;
        visible.current = now;
        if (now) {
          if (!muted && !userPaused.current && mayAutoplay()) clipRef.current.play();
        } else {
          userPaused.current = false;
          clipRef.current.stop();
        }
      },
      { threshold: [0, 0.6, 1], rootMargin: '-15% 0px -15% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [auto, music.url, music.start, music.end]);

  useEffect(() => {
    if (isMuted) clipRef.current.stop();
  }, [isMuted]);

  const onToggle = () => {
    if (clip.on) {
      userPaused.current = true;
      clip.stop();
    } else {
      userPaused.current = false;
      if (isMuted) setMuted(false);
      clip.play();
    }
  };
  const onMute = () => {
    if (isMuted) {
      setMuted(false);
      userPaused.current = false;
      clip.play();
    } else {
      setMuted(true);
    }
  };

  return (
    <div
      ref={box}
      className="row"
      data-noswipe
      style={{
        gap: 10,
        padding: '8px 10px',
        borderRadius: 14,
        background: dark ? 'rgba(18,16,26,0.72)' : 'var(--clay-soft)',
        color: dark ? '#fff' : 'var(--clay-dark)',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <button className="icon-btn" style={{ width: 36, height: 36, background: '#F0743E', color: '#fff' }} onClick={onToggle} aria-label={clip.on ? `Pause ${music.title}` : `Play ${music.title}`}>
        <PlayIcon playing={clip.on} />
      </button>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="ellipsis" style={{ fontSize: 13, fontWeight: 600 }}>
          {music.title}
          {music.artist && <span style={{ fontWeight: 400, opacity: 0.8 }}> · {music.artist}</span>}
        </div>
        <div style={{ height: 3, borderRadius: 2, background: dark ? 'rgba(255,255,255,0.25)' : 'rgba(154,52,18,0.2)', marginTop: 5, overflow: 'hidden' }}>
          <div style={{ width: `${clip.progress * 100}%`, height: '100%', background: '#F0743E' }} />
        </div>
      </div>
      <button className="icon-btn plain" style={{ width: 34, height: 34, color: 'inherit' }} onClick={onMute} aria-label={isMuted ? 'Turn song sound on' : 'Mute songs'} aria-pressed={isMuted}>
        <Icon name={isMuted ? 'mute' : 'volume'} size={18} />
      </button>
    </div>
  );
}

/** Choose the part of a song to play: drag the window or type the times. 5 to 60 seconds. */
export function TrimPanel({ sound, onBack, onDone }: { sound: Sound; onBack: () => void; onDone: (m: MusicRef) => void }) {
  const [total, setTotal] = useState(sound.seconds || 0);
  const [part, setPart] = useState(() => clampClip(0, DEFAULT_CLIP, sound.seconds || DEFAULT_CLIP, 'both'));
  const [fromText, setFromText] = useState(duration(part.start));
  const [toText, setToText] = useState(duration(part.end));
  const [head, setHead] = useState<number | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: 'start' | 'end' | 'both'; x: number; start: number; end: number } | null>(null);
  const partRef = useRef(part);
  partRef.current = part;

  useEffect(() => {
    const a = new Audio();
    a.preload = 'metadata';
    a.src = sound.url;
    const onMeta = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) {
        const t = Math.floor(a.duration);
        setTotal(t);
        setPart((p) => clampClip(p.start, p.end, t, 'both'));
      }
    };
    const onTime = () => {
      const p = partRef.current;
      if (a.currentTime >= p.end || a.currentTime < p.start - 1) a.currentTime = p.start;
      setHead(a.currentTime);
    };
    const onPause = () => setHead(null);
    a.addEventListener('loadedmetadata', onMeta);
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('pause', onPause);
    audio.current = a;
    return () => {
      a.pause();
      a.removeEventListener('loadedmetadata', onMeta);
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('pause', onPause);
      a.removeAttribute('src');
    };
  }, [sound.url]);

  useEffect(() => {
    setFromText(duration(part.start));
    setToText(duration(part.end));
  }, [part.start, part.end]);

  const len = total || Math.max(part.end, DEFAULT_CLIP);
  const pct = (t: number) => `${(t / len) * 100}%`;

  const restart = (p = partRef.current) => {
    const a = audio.current;
    if (a && !a.paused) a.currentTime = p.start;
  };
  const apply = (s: number, e: number, mode: 'start' | 'end' | 'both') => {
    const p = clampClip(s, e, total, mode);
    setPart(p);
    return p;
  };

  const onDown = (mode: 'start' | 'end' | 'both') => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { mode, x: e.clientX, start: part.start, end: part.end };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const w = track.current?.clientWidth ?? 1;
    if (!d) return;
    const dt = ((e.clientX - d.x) / w) * len;
    if (d.mode === 'both') apply(d.start + dt, d.end + dt, 'both');
    else if (d.mode === 'start') apply(d.start + dt, d.end, 'start');
    else apply(d.start, d.end + dt, 'end');
  };
  const onUp = () => {
    if (drag.current) restart();
    drag.current = null;
  };

  const commitText = (which: 'start' | 'end') => {
    const v = parseClock(which === 'start' ? fromText : toText);
    if (v == null) {
      setFromText(duration(part.start));
      setToText(duration(part.end));
      return;
    }
    const size = part.end - part.start;
    restart(which === 'start' ? apply(v, v > part.end - MIN_CLIP ? v + size : part.end, 'start') : apply(part.start, v, 'end'));
  };

  const preview = async () => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) return a.pause();
    if (playing && playing !== a) playing.pause();
    playing = a;
    a.currentTime = part.start;
    await a.play().catch(() => undefined);
  };

  const done = () => {
    audio.current?.pause();
    onDone(musicFromSound({ ...sound, seconds: total }, part.start, part.end));
  };

  const size = part.end - part.start;
  return (
    <div className="stack" data-noswipe>
      <div className="row" style={{ gap: 10 }}>
        <span className="icon-btn" style={{ width: 44, height: 44, borderRadius: 10, background: '#3B2A55', color: '#F0743E' }}>
          <Icon name="music" />
        </span>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="title ellipsis" style={{ fontWeight: 700 }}>
            {sound.title}
          </div>
          <div className="small muted">{sound.artist || 'Song'}{total ? ` · ${duration(total)}` : ''}</div>
        </div>
      </div>

      <div
        ref={track}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        style={{ position: 'relative', height: 64, borderRadius: 14, background: 'repeating-linear-gradient(90deg, var(--line-2) 0 3px, transparent 3px 7px)', backgroundColor: 'var(--sand-2)', touchAction: 'none', userSelect: 'none' }}
      >
        <div
          onPointerDown={onDown('both')}
          aria-hidden
          style={{ position: 'absolute', top: 0, bottom: 0, left: pct(part.start), width: pct(size), background: 'rgba(240,116,62,0.28)', border: '2.5px solid #F0743E', borderRadius: 12, cursor: 'grab', boxSizing: 'border-box' }}
        />
        {head != null && <div aria-hidden style={{ position: 'absolute', top: 6, bottom: 6, left: pct(head), width: 2, background: 'var(--ink)', borderRadius: 1, pointerEvents: 'none' }} />}
        {(['start', 'end'] as const).map((h) => (
          <div
            key={h}
            role="slider"
            tabIndex={0}
            aria-label={h === 'start' ? 'Start of the part' : 'End of the part'}
            aria-valuemin={0}
            aria-valuemax={len}
            aria-valuenow={h === 'start' ? part.start : part.end}
            aria-valuetext={duration(h === 'start' ? part.start : part.end)}
            onPointerDown={onDown(h)}
            onKeyDown={(e) => {
              const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
              if (!step) return;
              e.preventDefault();
              restart(h === 'start' ? apply(part.start + step, part.end, 'start') : apply(part.start, part.end + step, 'end'));
            }}
            style={{ position: 'absolute', top: -4, bottom: -4, left: `calc(${pct(h === 'start' ? part.start : part.end)} - 12px)`, width: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'ew-resize', touchAction: 'none' }}
          >
            <span style={{ width: 10, height: 40, borderRadius: 5, background: '#F0743E', boxShadow: '0 1px 4px rgba(0,0,0,0.25)' }} />
          </div>
        ))}
      </div>

      <div className="row" style={{ gap: 10 }}>
        <label className="grow stack" style={{ gap: 4 }}>
          <span className="label">From</span>
          <input className="input" inputMode="numeric" value={fromText} onChange={(e) => setFromText(e.target.value)} onBlur={() => commitText('start')} onKeyDown={(e) => e.key === 'Enter' && commitText('start')} aria-label="From, minutes and seconds" />
        </label>
        <label className="grow stack" style={{ gap: 4 }}>
          <span className="label">To</span>
          <input className="input" inputMode="numeric" value={toText} onChange={(e) => setToText(e.target.value)} onBlur={() => commitText('end')} onKeyDown={(e) => e.key === 'Enter' && commitText('end')} aria-label="To, minutes and seconds" />
        </label>
      </div>
      <div className="small muted" aria-live="polite">
        {duration(size)} selected · 5 seconds to 1 minute
      </div>

      <div className="row">
        <button className="btn btn-ghost" onClick={onBack}>
          Back
        </button>
        <button className="btn btn-soft grow" onClick={preview} style={{ color: 'var(--clay-dark)' }}>
          <PlayIcon playing={head != null} /> {head != null ? 'Stop' : 'Listen to this part'}
        </button>
      </div>
      <button className="btn btn-primary btn-lg btn-block" onClick={done}>
        Use {duration(part.start)} to {duration(part.end)}
      </button>
    </div>
  );
}

/** Official Spotify or YouTube player. */
export function LinkEmbed({ url }: { url: string }) {
  const link = parseMusicLink(url);
  const [show, setShow] = useState(false);
  if (!link) return null;
  if (!show) {
    return (
      <button className="row" onClick={() => setShow(true)} style={{ border: 0, borderRadius: 14, padding: '10px 12px', background: link.provider === 'spotify' ? '#1DB95422' : '#FF000014', textAlign: 'left', gap: 10 }}>
        <span className="icon-btn" style={{ width: 36, height: 36, background: link.provider === 'spotify' ? '#1DB954' : '#FF0000', color: '#fff' }}>
          <PlayIcon playing={false} />
        </span>
        <span className="grow">
          <span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>{link.provider === 'spotify' ? 'Play on Spotify' : 'Play on YouTube'}</span>
          <span className="small muted">Opens the official player</span>
        </span>
      </button>
    );
  }
  return (
    <iframe
      title={link.provider === 'spotify' ? 'Spotify player' : 'YouTube player'}
      src={link.embedUrl}
      width="100%"
      height={link.height}
      style={{ border: 0, borderRadius: 14 }}
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
      loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

interface PickerProps {
  open: boolean;
  onClose: () => void;
  onPick: (m: MusicRef) => void;
  onLink?: (url: string) => void;
}

/** Choose a song: team artists, the free library, or paste a Spotify / YouTube link. */
export function MusicPicker({ open, onClose, onPick, onLink }: PickerProps) {
  const me = useMe();
  const { memberById, toast } = useApp();
  const ask = useAsk();
  const [sounds, setSounds] = useState<Sound[] | null>(null);
  const [q, setQ] = useState('');
  const [link, setLink] = useState('');
  const [uploading, setUploading] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [owns, setOwns] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [trimming, setTrimming] = useState<Sound | null>(null);
  const previewAudio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => (open ? watchSounds(setSounds, () => setSounds([])) : undefined), [open]);
  useEffect(() => {
    if (!open) {
      previewAudio.current?.pause();
      setTrimming(null);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (sounds ?? []).filter((s) => !t || s.title.toLowerCase().includes(t) || s.artist.toLowerCase().includes(t));
  }, [sounds, q]);
  const team = filtered.filter((s) => s.kind === 'team');
  const library = filtered.filter((s) => s.kind === 'library');

  const togglePreview = (s: Sound) => {
    if (preview === s.id) {
      previewAudio.current?.pause();
      setPreview(null);
      return;
    }
    previewAudio.current?.pause();
    const a = new Audio(s.url);
    previewAudio.current = a;
    a.play().catch(() => undefined);
    a.onended = () => setPreview(null);
    setPreview(s.id);
  };

  const pick = (s: Sound) => {
    previewAudio.current?.pause();
    setPreview(null);
    setTrimming(s);
  };

  const upload = async () => {
    if (!file) return toast('Choose a song file');
    if (!title.trim()) return toast('Give the song a title');
    if (!owns) return toast('Tick the box to confirm you can share this song');
    setUploading(true);
    try {
      await uploadSound(me.uid, { file, title, artist: me.preferredName, kind: 'team', source: '' });
      setFile(null);
      setTitle('');
      setOwns(false);
      toast('Your song is in Team artists');
    } catch (e) {
      toast(errorText(e));
    } finally {
      setUploading(false);
    }
  };

  const useLink = () => {
    const p = parseMusicLink(link);
    if (!p) return toast('Paste a Spotify or YouTube link');
    onLink?.(p.url);
    setLink('');
    onClose();
  };

  const row = (s: Sound) => (
    <div key={s.id} className="list-item" style={{ padding: '8px 4px', minHeight: 58 }}>
      <button className="icon-btn" style={{ width: 44, height: 44, borderRadius: 10, background: s.kind === 'team' ? '#3B2A55' : 'var(--teal-soft)', color: s.kind === 'team' ? '#F0743E' : 'var(--teal)' }} onClick={() => togglePreview(s)} aria-label={preview === s.id ? `Stop ${s.title}` : `Preview ${s.title}`}>
        <PlayIcon playing={preview === s.id} />
      </button>
      <button className="grow" style={{ border: 0, background: 'none', textAlign: 'left', padding: 0 }} onClick={() => pick(s)}>
        <span className="title ellipsis" style={{ display: 'block', fontSize: 14 }}>
          {s.title}
        </span>
        <span className="sub">
          {s.artist || memberById(s.uploadedBy)?.preferredName || 'Unknown'}
          {s.seconds ? ` · ${duration(s.seconds)}` : ''}
          {s.kind === 'library' && s.source ? ` · ${s.source}` : ''}
        </span>
      </button>
      {(s.uploadedBy === me.uid || me.role === 'admin') && (
        <button className="icon-btn plain" style={{ width: 34, height: 34 }} aria-label={`Delete ${s.title}`} onClick={async () => (await ask(`Delete "${s.title}"?`, 'Delete', 'It is removed from Team artists for everyone.')) && deleteSound(s).catch((e) => toast(errorText(e)))}>
          <Icon name="trash" size={16} />
        </button>
      )}
      <button className="btn btn-primary" style={{ height: 36, padding: '0 12px', fontSize: 13 }} onClick={() => pick(s)}>
        Use
      </button>
    </div>
  );

  return (
    <Sheet open={open} onClose={onClose} title={trimming ? 'Choose the part' : 'Add a song'}>
      {trimming ? (
        <TrimPanel
          sound={trimming}
          onBack={() => setTrimming(null)}
          onDone={(m) => {
            onPick(m);
            setTrimming(null);
            onClose();
          }}
        />
      ) : (
      <div className="stack">
        <input className="input" placeholder="Search songs or artists" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search songs" />
        {sounds === null && (
          <div className="row" style={{ justifyContent: 'center', padding: 20 }}>
            <Bubbles size={40} tail label="Loading songs" />
          </div>
        )}
        {sounds && (
          <>
            <div className="section-label" style={{ margin: '4px 0 0' }}>
              Team artists
            </div>
            {team.length ? <div>{team.map(row)}</div> : <div className="small muted">No team songs yet. Upload yours below.</div>}
            <div className="section-label" style={{ margin: '4px 0 0' }}>
              Free music library
            </div>
            {library.length ? <div>{library.map(row)}</div> : <div className="small muted">The admin adds free tracks here (for example from Pixabay).</div>}
          </>
        )}

        {onLink && (
          <div className="card stack" style={{ background: 'var(--sand-2)' }}>
            <span className="label">Famous song? Paste a Spotify or YouTube link</span>
            <div className="row">
              <input className="input grow" placeholder="https://open.spotify.com/track/…" value={link} onChange={(e) => setLink(e.target.value)} aria-label="Spotify or YouTube link" />
              <button className="btn btn-dark" onClick={useLink}>
                Add
              </button>
            </div>
            <span className="hint">It plays in their official player under your post.</span>
          </div>
        )}

        <div className="stack" style={{ border: '1.5px dashed var(--line-2)', borderRadius: 16, padding: 14 }}>
          <strong style={{ fontSize: 14 }}>Upload your own song</strong>
          <input type="file" accept="audio/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Song file" />
          <input className="input" placeholder="Song title" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Song title" />
          <label className="row small" style={{ alignItems: 'flex-start', gap: 10 }}>
            <input type="checkbox" checked={owns} onChange={(e) => setOwns(e.target.checked)} style={{ width: 20, height: 20, margin: 0, accentColor: 'var(--teal)', flexShrink: 0 }} />I made this song or I have the right to share it
          </label>
          <button className="btn btn-dark btn-block" onClick={upload} disabled={uploading}>
            {uploading ? <Bubbles size={28} a="#fff" b="#F0743E" /> : 'Upload song'}
          </button>
        </div>
      </div>
      )}
    </Sheet>
  );
}
