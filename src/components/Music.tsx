import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, PlayIcon } from './Icon';
import { Sheet } from './ui';
import { Bubbles } from './Loader';
import { useApp, useMe } from '../AppContext';
import { CLIP_SECONDS, deleteSound, musicFromSound, uploadSound, watchSounds } from '../data/sounds';
import { errorText } from '../data/util';
import { parseMusicLink } from '../lib/links';
import { duration } from '../lib/time';
import type { MusicRef, Sound } from '../data/types';

let playing: HTMLAudioElement | null = null;

/** Plays a 30-second clip of a song. Starts only when tapped (phones block autoplay with sound). */
export function useClip(music: MusicRef | null) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [on, setOn] = useState(false);
  const [progress, setProgress] = useState(0);

  const url = music?.url ?? '';
  const startAt = music?.start ?? 0;
  useEffect(() => {
    if (!url) return;
    const a = new Audio();
    a.preload = 'none';
    a.src = url;
    const start = startAt;
    const onTime = () => {
      const p = (a.currentTime - start) / CLIP_SECONDS;
      setProgress(Math.max(0, Math.min(1, p)));
      if (a.currentTime >= start + CLIP_SECONDS) {
        a.pause();
        a.currentTime = start;
      }
    };
    const onPause = () => setOn(false);
    const onPlay = () => setOn(true);
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('pause', onPause);
    a.addEventListener('play', onPlay);
    a.addEventListener('ended', onPause);
    audio.current = a;
    return () => {
      a.pause();
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('ended', onPause);
      if (playing === a) playing = null;
    };
  }, [url, startAt]);

  const toggle = async () => {
    const a = audio.current;
    if (!a || !music) return;
    if (on) {
      a.pause();
      return;
    }
    if (playing && playing !== a) playing.pause();
    playing = a;
    try {
      if (a.currentTime < music.start || a.currentTime >= music.start + CLIP_SECONDS) a.currentTime = music.start;
      await a.play();
    } catch {
      setOn(false);
    }
  };

  const stop = () => audio.current?.pause();
  return { on, progress, toggle, stop };
}

/** Song bar shown on a photo, like Instagram: name of the song and a play button. */
export function MusicBar({ music, dark = true }: { music: MusicRef; dark?: boolean }) {
  const clip = useClip(music);
  return (
    <div
      className="row"
      style={{
        gap: 10,
        padding: '8px 10px',
        borderRadius: 14,
        background: dark ? 'rgba(18,16,26,0.72)' : 'var(--clay-soft)',
        color: dark ? '#fff' : 'var(--clay-dark)',
      }}
    >
      <button
        className="icon-btn"
        style={{ width: 36, height: 36, background: '#F0743E', color: '#fff' }}
        onClick={(e) => {
          e.stopPropagation();
          clip.toggle();
        }}
        aria-label={clip.on ? `Pause ${music.title}` : `Play ${music.title}`}
      >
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
      <Icon name="music" size={16} />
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
  const [sounds, setSounds] = useState<Sound[] | null>(null);
  const [q, setQ] = useState('');
  const [link, setLink] = useState('');
  const [uploading, setUploading] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [owns, setOwns] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const previewAudio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => (open ? watchSounds(setSounds, () => setSounds([])) : undefined), [open]);
  useEffect(() => {
    if (!open) previewAudio.current?.pause();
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
    onPick(musicFromSound(s));
    onClose();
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
        <button className="icon-btn plain" style={{ width: 34, height: 34 }} aria-label={`Delete ${s.title}`} onClick={() => window.confirm(`Delete "${s.title}"?`) && deleteSound(s).catch((e) => toast(errorText(e)))}>
          <Icon name="trash" size={16} />
        </button>
      )}
      <button className="btn btn-primary" style={{ height: 36, padding: '0 12px', fontSize: 13 }} onClick={() => pick(s)}>
        Use
      </button>
    </div>
  );

  return (
    <Sheet open={open} onClose={onClose} title="Add a song">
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
    </Sheet>
  );
}
