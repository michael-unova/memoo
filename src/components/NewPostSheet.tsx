import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sheet } from './ui';
import { Icon } from './Icon';
import { Avatar } from './Avatar';
import { useApp, useMe } from '../AppContext';
import { useRecorder } from '../hooks/useRecorder';
import { POST_TYPES, POST_TYPE_ORDER, type PostType } from '../lib/catalog';
import { duration, isoDate } from '../lib/time';
import type { VoiceResult } from '../lib/voice';
import { MAX_POST_IMAGES, createPost } from '../data/posts';
import { errorText } from '../data/util';

export function NewPostSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useMe();
  const { toast } = useApp();
  const nav = useNavigate();
  const [type, setType] = useState<PostType>('info');
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [voice, setVoice] = useState<VoiceResult | null>(null);
  const [eventDate, setEventDate] = useState(isoDate(new Date()));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recorder = useRecorder(setError);
  const canUrgent = me.role === 'lead' || me.role === 'admin';
  const types = POST_TYPE_ORDER.filter((t) => t !== 'urgent' || canUrgent);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const reset = () => {
    setType('info');
    setText('');
    setFiles([]);
    setVoice(null);
    setError(null);
    setBusy(null);
    recorder.cancel();
  };

  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const pick = (list: FileList | null) => {
    if (!list) return;
    const next = [...files, ...Array.from(list)].slice(0, MAX_POST_IMAGES);
    if (files.length + list.length > MAX_POST_IMAGES) setError(`Up to ${MAX_POST_IMAGES} photos per post`);
    setFiles(next);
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

  const submit = async () => {
    setError(null);
    if (!text.trim() && files.length === 0 && !voice) {
      setError('Write something, add a photo or a voice note');
      return;
    }
    try {
      await createPost(me.uid, { type, text, files, voice, eventDate: POST_TYPES[type].dated ? eventDate : null }, setBusy);
      reset();
      onClose();
      toast('Posted');
      nav('/');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setBusy(null);
      setError(errorText(e));
    }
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
          <div className="field">
            <label htmlFor="post-date">{type === 'dresscode' ? 'Which day?' : 'Event date'}</label>
            <input id="post-date" type="date" className="input" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
          </div>
        )}

        {previews.length > 0 && (
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {previews.map((u, i) => (
              <div key={u} style={{ position: 'relative', width: 76, height: 76 }}>
                <img src={u} alt="" style={{ width: 76, height: 76, objectFit: 'cover', borderRadius: 12 }} />
                <button
                  className="icon-btn"
                  aria-label="Remove photo"
                  style={{ position: 'absolute', top: -8, right: -8, width: 28, height: 28, background: 'var(--ink)', color: '#fff' }}
                  onClick={() => setFiles(files.filter((_, j) => j !== i))}
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            ))}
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

        {error && <div className="error-text">{error}</div>}

        <div className="row">
          <input
            ref={fileInput}
            type="file"
            accept="image/*,.heic,.heif"
            multiple
            hidden
            onChange={(e) => {
              pick(e.target.files);
              e.target.value = '';
            }}
          />
          <button className="icon-btn soft" aria-label="Add photos" onClick={() => fileInput.current?.click()} disabled={!!busy}>
            <Icon name="image" />
          </button>
          <button
            className="icon-btn soft"
            aria-label={recorder.recording ? 'Stop recording' : 'Record a voice note'}
            onClick={toggleRecord}
            disabled={!!busy || !!voice}
            style={recorder.recording ? { background: 'var(--clay)', color: '#fff' } : { color: 'var(--clay)' }}
          >
            <Icon name={recorder.recording ? 'check' : 'mic'} />
          </button>
          <span className="grow small muted">{busy ?? ''}</span>
          <button className="btn btn-primary" onClick={submit} disabled={!!busy || recorder.recording}>
            {busy ? 'Posting' : 'Post'}
          </button>
        </div>
        {!canUrgent && <div className="hint">Only team leads can mark a post as Urgent.</div>}
      </div>
    </Sheet>
  );
}
