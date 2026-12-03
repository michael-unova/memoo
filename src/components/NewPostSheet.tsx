import { useRef, useState } from 'react';
import { DateField } from './Pickers';
import { PHOTO_ACCEPT, snapshotFiles } from '../lib/media';
import { useNavigate } from 'react-router-dom';
import { Sheet } from './ui';
import { Icon } from './Icon';
import { Avatar } from './Avatar';
import { useMe } from '../AppContext';
import { useRecorder } from '../hooks/useRecorder';
import { POST_TYPES, POST_TYPE_ORDER, type PostType } from '../lib/catalog';
import { duration, isoDate } from '../lib/time';
import type { VoiceResult } from '../lib/voice';
import { MAX_POST_IMAGES } from '../data/posts';
import { queuePost } from '../data/uploads';
import { PhotoEditor, loadPhotos, photoCrop, type Aspect, type EditablePhoto } from './PhotoEditor';
import { MusicPicker } from './Music';
import { Bubbles } from './Loader';
import { parseMusicLink } from '../lib/links';
import type { MusicRef } from '../data/types';

export function NewPostSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useMe();
  const nav = useNavigate();
  const [type, setType] = useState<PostType>('info');
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<EditablePhoto[]>([]);
  const [aspect, setAspect] = useState<Aspect>('portrait');
  const [editing, setEditing] = useState(false);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [voice, setVoice] = useState<VoiceResult | null>(null);
  const [eventDate, setEventDate] = useState(isoDate(new Date()));
  const [music, setMusic] = useState<MusicRef | null>(null);
  const [musicLink, setMusicLink] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recorder = useRecorder(setError);
  const canUrgent = me.role === 'lead' || me.role === 'admin';
  const types = POST_TYPE_ORDER.filter((t) => t !== 'urgent' || canUrgent);

  const reset = (keep?: string) => {
    photos.forEach((p) => p.preview !== keep && URL.revokeObjectURL(p.preview));
    setType('info');
    setText('');
    setPhotos([]);
    setAspect('portrait');
    setEditing(false);
    setVoice(null);
    setMusic(null);
    setMusicLink(null);
    setError(null);
    recorder.cancel();
  };

  const close = () => {
    reset();
    onClose();
  };

  const addFiles = async (list: File[]) => {
    const room = MAX_POST_IMAGES - photos.length;
    if (room <= 0) return setError(`Up to ${MAX_POST_IMAGES} photos per post`);
    if (list.length > room) setError(`Up to ${MAX_POST_IMAGES} photos per post`);
    setLoadingPhotos(true);
    const { photos: added, failed, reason } = await loadPhotos(list.slice(0, room));
    setLoadingPhotos(false);
    if (failed) setError(failed === 1 ? reason || 'One photo could not be opened.' : `${failed} photos could not be opened. ${reason}`);
    if (added.length) {
      setPhotos((prev) => [...prev, ...added].slice(0, MAX_POST_IMAGES));
      setEditing(true);
    }
  };

  const toggleRecord = async () => {
    setError(null);
    if (recorder.recording) {
      const v = await recorder.stop();
      if (v) setVoice(v);
    } else {
      await recorder.start(async () => {
        const v = await recorder.stop();
        if (v) setVoice(v);
      });
    }
  };

  const submit = () => {
    setError(null);
    if (!text.trim() && photos.length === 0 && !voice && !musicLink) {
      setError('Write something, add a photo, a voice note or a song');
      return;
    }
    const thumb = photos[0]?.preview ?? null;
    queuePost(
      me.uid,
      { type, text, photos: photos.map((p) => ({ file: p.file, crop: photoCrop(p, aspect) })), voice, music, musicLink, eventDate: POST_TYPES[type].dated ? eventDate : null },
      thumb,
    );
    reset(thumb ?? undefined);
    onClose();
    nav('/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <Sheet open={open} onClose={close} title="New post">
      <div className="stack">
        <div className="row">
          <Avatar member={me} size={40} />
          <div className="grow">
            <div style={{ fontWeight: 700 }}>{me.preferredName}</div>
            <div className="small muted">Everyone in the team will see it</div>
          </div>
        </div>

        <div className="chips" style={{ padding: 0 }} role="radiogroup" aria-label="Post type">
          {types.map((t) => {
            const s = POST_TYPES[t];
            const on = type === t;
            return (
              <button
                key={t}
                role="radio"
                aria-checked={on}
                className="chip"
                style={on ? { background: s.fg, color: '#fff' } : { background: s.bg, color: s.fg }}
                onClick={() => setType(t)}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        <label className="sr-only" htmlFor="post-text">
          What's new
        </label>
        <textarea
          id="post-text"
          className="textarea"
          placeholder={type === 'dresscode' ? 'Example: All in red and white for the Christmas photo' : `What's new, ${me.preferredName}?`}
          value={text}
          maxLength={5000}
          onChange={(e) => setText(e.target.value)}
          rows={4}
        />

        {POST_TYPES[type].dated && (
          <DateField id="post-date" label={type === 'dresscode' ? 'Which day?' : 'Event date'} value={eventDate} onChange={(v) => setEventDate(v ?? isoDate(new Date()))} />
        )}

        {photos.length > 0 && (
          <div className="row" style={{ gap: 8, overflowX: 'auto', paddingTop: 8 }} data-noswipe>
            {photos.map((p, i) => {
              const c = photoCrop(p, aspect);
              const box = aspect === 'square' ? 84 : 76;
              const h = aspect === 'portrait' ? 95 : aspect === 'square' ? 84 : Math.round(76 / (p.width / p.height));
              return (
                <div key={p.id} style={{ position: 'relative', flexShrink: 0 }}>
                  <button onClick={() => setEditing(true)} aria-label={`Edit photo ${i + 1}`} style={{ width: box, height: Math.min(h, 120), padding: 0, border: 0, borderRadius: 12, overflow: 'hidden', background: 'var(--sand-2)', display: 'block' }}>
                    <img
                      src={p.preview}
                      alt=""
                      style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: c ? `${(c.x / Math.max(0.0001, 1 - c.w)) * 100}% ${(c.y / Math.max(0.0001, 1 - c.h)) * 100}%` : 'center', transform: c && p.zoom > 1 ? `scale(${p.zoom})` : undefined }}
                    />
                  </button>
                  <button
                    className="icon-btn"
                    aria-label={`Remove photo ${i + 1}`}
                    style={{ position: 'absolute', top: -8, right: -8, width: 28, height: 28, background: 'var(--ink)', color: '#fff' }}
                    onClick={() => {
                      URL.revokeObjectURL(p.preview);
                      setPhotos(photos.filter((x) => x.id !== p.id));
                    }}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              );
            })}
            <button className="btn btn-soft" style={{ height: 40, flexShrink: 0, alignSelf: 'center' }} onClick={() => setEditing(true)}>
              <Icon name="crop" size={16} /> Edit
            </button>
          </div>
        )}
        {loadingPhotos && (
          <div className="row small muted" style={{ gap: 8 }}>
            <Bubbles size={26} /> Opening photos
          </div>
        )}

        {recorder.recording && (
          <div className="recording">
            <span className="rec-dot" />
            {duration(recorder.seconds)}
            <div className="level">
              <div style={{ width: `${Math.round(recorder.level * 100)}%` }} />
            </div>
          </div>
        )}
        {voice && !recorder.recording && (
          <div className="row card" style={{ background: 'var(--sand-2)', padding: 10 }}>
            <Icon name="mic" size={18} style={{ color: 'var(--clay)' }} />
            <span className="grow">Voice note · {duration(voice.seconds)}</span>
            <button className="btn btn-ghost" style={{ height: 36 }} onClick={() => setVoice(null)}>
              Remove
            </button>
          </div>
        )}

        {music && (
          <div className="row card" style={{ background: 'var(--clay-soft)', color: 'var(--clay-dark)', padding: 10 }}>
            <Icon name="music" size={18} />
            <span className="grow ellipsis" style={{ fontWeight: 600 }}>
              {music.title}
              {music.artist ? ` · ${music.artist}` : ''}
              <span style={{ display: 'block', fontWeight: 400, fontSize: 12 }}>
                Plays {duration(music.start)} to {duration(music.end)}
              </span>
            </span>
            <button className="btn btn-ghost" style={{ height: 34 }} onClick={() => setPicking(true)}>
              Change
            </button>
            <button className="btn btn-ghost" style={{ height: 34 }} onClick={() => setMusic(null)}>
              Remove
            </button>
          </div>
        )}
        {musicLink && (
          <div className="row card" style={{ background: 'var(--sand-2)', padding: 10 }}>
            <Icon name="link" size={18} />
            <span className="grow ellipsis small">{parseMusicLink(musicLink)?.provider === 'spotify' ? 'Spotify song' : 'YouTube song'}</span>
            <button className="btn btn-ghost" style={{ height: 34 }} onClick={() => setMusicLink(null)}>
              Remove
            </button>
          </div>
        )}
        {photos.length > 0 && !music && <div className="hint">Tip: add a song to your photos with the music button.</div>}

        {error && <div className="error-text">{error}</div>}

        <div className="row">
          <input
            ref={fileInput}
            type="file"
            accept={PHOTO_ACCEPT}
            multiple
            hidden
            onChange={async (e) => {
              const input = e.target;
              setLoadingPhotos(true);
              const list = await snapshotFiles(input.files);
              input.value = '';
              setLoadingPhotos(false);
              if (list.length) void addFiles(list);
            }}
          />
          <button className="icon-btn soft" aria-label="Add photos" onClick={() => fileInput.current?.click()} disabled={loadingPhotos || photos.length >= MAX_POST_IMAGES}>
            <Icon name="image" />
          </button>
          <button
            className="icon-btn soft"
            aria-label={recorder.recording ? 'Stop recording' : 'Record a voice note'}
            onClick={toggleRecord}
            disabled={!!voice}
            style={recorder.recording ? { background: 'var(--clay)', color: '#fff' } : { color: 'var(--clay)' }}
          >
            <Icon name={recorder.recording ? 'check' : 'mic'} />
          </button>
          <button className="icon-btn soft" aria-label="Add a song" onClick={() => setPicking(true)} style={{ color: 'var(--clay)' }}>
            <Icon name="music" />
          </button>
          <span className="grow" />
          <button className="btn btn-primary" onClick={submit} disabled={loadingPhotos || recorder.recording}>
            Post
          </button>
        </div>
        {!canUrgent && <div className="hint">Only team leads can mark a post as Urgent.</div>}
      </div>
      <MusicPicker open={picking} onClose={() => setPicking(false)} onPick={setMusic} onLink={setMusicLink} />
      {editing && photos.length > 0 && (
        <PhotoEditor
          photos={photos}
          aspect={aspect}
          max={MAX_POST_IMAGES}
          onChange={(next, a) => {
            setPhotos(next);
            setAspect(a);
          }}
          onAdd={addFiles}
          onClose={() => setEditing(false)}
        />
      )}
    </Sheet>
  );
}
