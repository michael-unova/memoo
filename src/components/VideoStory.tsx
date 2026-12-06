import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useApp, useMe } from '../AppContext';
import { createVideoStory, type VideoUpload } from '../data/stories';
import { errorText } from '../data/util';
import { snapshotFiles } from '../lib/media';
import { lockScroll } from '../lib/scrollLock';
import {
  AUDIO_BITRATE,
  MAX_RAW_BYTES,
  MAX_STORY_SECONDS,
  VIDEO_ACCEPT,
  VIDEO_BITRATE,
  baseMime,
  canMakeLighter,
  clock,
  makeLighter,
  mb,
  posterAt,
  posterFromElement,
  probeVideo,
  recorderMime,
  thumbStrip,
  type Frame,
} from '../lib/video';
import { Icon } from './Icon';
import { useAsk } from './Dialog';

interface Source {
  url: string;
  blob: Blob;
  mime: string;
  duration: number;
  width: number;
  height: number;
  /** Recorded here: already small, sent as it is. */
  recorded: boolean;
  poster: Frame | null;
}

type Phase = 'camera' | 'nocamera' | 'edit' | 'working';

const MIN_SECONDS = 1;

export function VideoStory({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <VideoStoryInner onClose={onClose} />;
}

function VideoStoryInner({ onClose }: { onClose: () => void }) {
  const me = useMe();
  const { toast } = useApp();
  const ask = useAsk();
  const [phase, setPhase] = useState<Phase>('camera');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [src, setSrc] = useState<Source | null>(null);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [caption, setCaption] = useState('');
  const [muted, setMuted] = useState(false);
  const [work, setWork] = useState<{ label: string; p: number } | null>(null);
  const [lighterSize, setLighterSize] = useState<number | null>(null);
  const live = useRef<HTMLVideoElement>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const poster = useRef<Frame | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const captureInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => lockScroll(), []);

  const stopCamera = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  useEffect(
    () => () => {
      stopCamera();
      abort.current?.abort();
      if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
      urls.current.forEach((u) => URL.revokeObjectURL(u));
    },
    [stopCamera],
  );

  const startCamera = useCallback(
    async (face: 'environment' | 'user') => {
      stopCamera();
      if (!navigator.mediaDevices?.getUserMedia || !recorderMime()) return setPhase('nocamera');
      const video = { facingMode: { ideal: face }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } };
      try {
        let s: MediaStream;
        try {
          s = await navigator.mediaDevices.getUserMedia({ video, audio: { echoCancellation: true, noiseSuppression: true } });
        } catch {
          // No microphone: a silent video is better than nothing.
          s = await navigator.mediaDevices.getUserMedia({ video, audio: false });
        }
        stream.current = s;
        if (live.current) {
          live.current.srcObject = s;
          await live.current.play().catch(() => undefined);
        }
        setPhase('camera');
      } catch {
        setPhase('nocamera');
      }
    },
    [stopCamera],
  );

  useEffect(() => {
    if (phase === 'camera' && !stream.current) void startCamera(facing);
  }, [phase, facing, startCamera]);

  // Recording timer, and the 30-second limit.
  useEffect(() => {
    if (!recording) return;
    const t = window.setInterval(() => {
      const s = (Date.now() - startedAt.current) / 1000;
      setElapsed(s);
      if (s >= MAX_STORY_SECONDS) stopRecording();
    }, 100);
    return () => window.clearInterval(t);
  }, [recording]); // eslint-disable-line react-hooks/exhaustive-deps

  const track = (u: string) => (urls.current.push(u), u);

  const startRecording = () => {
    const s = stream.current;
    if (!s) return;
    const mime = recorderMime();
    try {
      const r = new MediaRecorder(s, { mimeType: mime, videoBitsPerSecond: VIDEO_BITRATE, audioBitsPerSecond: AUDIO_BITRATE });
      chunks.current = [];
      poster.current = null;
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        const seconds = Math.min(MAX_STORY_SECONDS, (Date.now() - startedAt.current) / 1000);
        const blob = new Blob(chunks.current, { type: baseMime(mime) });
        stopCamera();
        if (seconds < MIN_SECONDS || blob.size < 1000) {
          toast('Hold on a bit longer: at least 1 second');
          setPhase('camera');
          return;
        }
        const v = live.current;
        setSrc({ url: track(URL.createObjectURL(blob)), blob, mime: baseMime(mime), duration: seconds, width: v?.videoWidth ?? 720, height: v?.videoHeight ?? 1280, recorded: true, poster: poster.current });
        setStart(0);
        setEnd(seconds);
        setThumbs([]);
        setLighterSize(blob.size);
        setPhase('edit');
      };
      rec.current = r;
      r.start(500);
      startedAt.current = Date.now();
      setElapsed(0);
      setRecording(true);
      // Cover picture from the first moments.
      window.setTimeout(() => {
        if (live.current && live.current.videoWidth) void posterFromElement(live.current, facing === 'user').then((f) => (poster.current = f)).catch(() => undefined);
      }, 400);
    } catch {
      toast('This phone cannot record here. Pick a video instead.');
      setPhase('nocamera');
    }
  };

  const stopRecording = () => {
    setRecording(false);
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
  };

  const loadFile = async (list: FileList | null) => {
    const f = (await snapshotFiles(list))[0];
    if (!f) return;
    if (!f.type.startsWith('video/') && !/\.(mp4|mov|webm|3gp|m4v)$/i.test(f.name)) return toast('Please choose a video');
    stopCamera();
    const url = track(URL.createObjectURL(f));
    setWork({ label: 'Opening the video', p: 0 });
    try {
      const meta = await probeVideo(url);
      if (!meta.duration) throw new Error('This video could not be read on this phone.');
      setSrc({ url, blob: f, mime: f.type || 'video/mp4', duration: meta.duration, width: meta.width, height: meta.height, recorded: false, poster: null });
      setStart(0);
      setEnd(Math.min(MAX_STORY_SECONDS, meta.duration));
      setLighterSize(null);
      setThumbs([]);
      setPhase('edit');
      void thumbStrip(url, meta.duration).then(setThumbs).catch(() => undefined);
    } catch (e) {
      toast(errorText(e));
      setPhase(stream.current ? 'camera' : 'nocamera');
    } finally {
      setWork(null);
    }
  };

  // Preview loops inside the kept part.
  useEffect(() => {
    const v = preview.current;
    if (phase !== 'edit' || !v || !src) return;
    const onTime = () => {
      if (v.currentTime >= end - 0.05 || v.currentTime < start - 0.3) v.currentTime = start;
    };
    const onEnded = () => {
      v.currentTime = start;
      void v.play().catch(() => undefined);
    };
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('ended', onEnded);
    return () => {
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('ended', onEnded);
    };
  }, [phase, src, start, end]);

  useEffect(() => {
    const v = preview.current;
    if (phase === 'edit' && v && src) {
      if (Math.abs(v.currentTime - start) > 0.3) v.currentTime = start;
      void v.play().catch(() => {
        v.muted = true;
        setMuted(true);
        void v.play().catch(() => undefined);
      });
    }
  }, [phase, src, start]);

  const retake = async () => {
    if (src && !(await ask('Start again?', 'Start again', 'This video will be thrown away.'))) return;
    setSrc(null);
    setCaption('');
    setPhase('camera');
  };

  const share = async () => {
    if (!src) return;
    preview.current?.pause();
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      let up: VideoUpload;
      let cover = src.poster;
      const keep = end - start;
      const untouched = start < 0.05 && Math.abs(end - src.duration) < 0.1;
      const alreadyLight = src.blob.size <= ((VIDEO_BITRATE + AUDIO_BITRATE) / 8) * Math.max(keep, 1) * 1.4;
      if (src.recorded || (untouched && alreadyLight && src.duration <= MAX_STORY_SECONDS + 0.5)) {
        up = { blob: src.blob, mime: src.mime, width: src.width, height: src.height, start: 0, end: src.duration };
      } else {
        let made: VideoUpload | null = null;
        if (canMakeLighter()) {
          setWork({ label: 'Making it lighter for everyone', p: 0 });
          try {
            const l = await makeLighter(src.url, start, end, (p) => setWork({ label: 'Making it lighter for everyone', p }), ctrl.signal);
            made = { blob: l.blob, mime: l.mime, width: l.width, height: l.height, start: 0, end: l.duration };
            setLighterSize(l.blob.size);
          } catch (e) {
            if ((e as DOMException).name === 'AbortError') throw e;
            made = null;
          }
        }
        if (!made) {
          if (src.blob.size > MAX_RAW_BYTES) throw new Error(`This video is too big for this phone (${mb(src.blob.size)}). Try a shorter one, or record it in Memoo.`);
          made = { blob: src.blob, mime: src.mime, width: src.width, height: src.height, start, end };
        }
        up = made;
      }
      if (!cover) cover = await posterAt(src.url, start).catch(() => null);
      if (!cover) throw new Error('Could not read the video picture. Try again.');
      setWork({ label: 'Sending', p: 0 });
      await createVideoStory(me.uid, up, cover, caption, (p) => setWork({ label: 'Sending', p }));
      toast('Video story shared for 24 hours');
      onClose();
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') toast(errorText(e));
      setWork(null);
    } finally {
      abort.current = null;
    }
  };

  const close = async () => {
    if (work) {
      if (!(await ask('Stop sending this video?', 'Stop'))) return;
      abort.current?.abort();
    } else if (src && !(await ask('Throw this video away?', 'Throw away'))) return;
    onClose();
  };

  const limit = MAX_STORY_SECONDS;
  return (
    <div className="vs" role="dialog" aria-modal="true" aria-label="Video story">
      <input ref={fileInput} type="file" accept={VIDEO_ACCEPT} hidden onChange={(e) => (void loadFile(e.target.files), (e.target.value = ''))} />
      <input ref={captureInput} type="file" accept="video/*" capture="environment" hidden onChange={(e) => (void loadFile(e.target.files), (e.target.value = ''))} />

      {(phase === 'camera' || phase === 'nocamera') && (
        <>
          <div className="vs-stage">
            <video ref={live} className={facing === 'user' ? 'mirror' : ''} playsInline muted autoPlay />
            {phase === 'nocamera' && (
              <div className="vs-empty">
                <span style={{ fontSize: 44 }}>🎬</span>
                <b>Make a video story</b>
                <span className="small" style={{ opacity: 0.8 }}>Up to {limit} seconds, gone after 24 hours.</span>
                <button className="btn btn-lg" style={{ background: '#F0743E', color: '#fff' }} onClick={() => captureInput.current?.click()}>
                  <Icon name="camera" size={20} /> Record with the camera
                </button>
                <button className="btn btn-lg" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff' }} onClick={() => fileInput.current?.click()}>
                  <Icon name="image" size={20} /> From my gallery
                </button>
              </div>
            )}
          </div>
          <div className="vs-top">
            <button className="vs-round" aria-label="Close" onClick={close} disabled={recording}>
              <Icon name="close" size={22} />
            </button>
            {phase === 'camera' && (
              <span className={`vs-timer${recording ? ' on' : ''}`}>
                {recording && <i />}
                {clock(elapsed)} / {clock(limit)}
              </span>
            )}
            {phase === 'camera' ? (
              <button className="vs-round" aria-label="Switch camera" disabled={recording} onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}>
                <Icon name="rotate" size={22} />
              </button>
            ) : (
              <span style={{ width: 44 }} />
            )}
          </div>
          {phase === 'camera' && (
            <div className="vs-bottom">
              <button className="vs-gallery" aria-label="Pick a video from my gallery" onClick={() => fileInput.current?.click()} disabled={recording}>
                <Icon name="image" size={22} />
              </button>
              <button className={`vs-rec${recording ? ' on' : ''}`} aria-label={recording ? 'Stop recording' : 'Start recording'} onClick={recording ? stopRecording : startRecording}>
                <svg width="96" height="96" viewBox="0 0 96 96" aria-hidden="true">
                  <circle cx="48" cy="48" r="44" stroke="rgba(255,255,255,0.4)" strokeWidth="6" fill="none" />
                  <circle cx="48" cy="48" r="44" stroke="#F0743E" strokeWidth="6" fill="none" strokeDasharray="276.5" strokeDashoffset={276.5 * (1 - Math.min(1, elapsed / limit))} strokeLinecap="round" transform="rotate(-90 48 48)" />
                </svg>
                <span />
              </button>
              <span style={{ width: 52 }} />
            </div>
          )}
          {phase === 'camera' && <p className="vs-hint">{recording ? 'Tap to stop' : 'Tap to start recording'}</p>}
        </>
      )}

      {phase === 'edit' && src && (
        <div className="vs-edit">
          <div className="vs-top static">
            <button className="vs-round" aria-label="Start again" onClick={retake}>
              <Icon name="back" size={22} />
            </button>
            <b className="grow" style={{ fontSize: 18 }}>
              Your video story
            </b>
            <button className="vs-round" aria-label={muted ? 'Sound on' : 'Sound off'} onClick={() => (setMuted(!muted), preview.current && (preview.current.muted = !muted))}>
              <Icon name={muted ? 'mute' : 'volume'} size={20} />
            </button>
          </div>
          <div className="vs-preview">
            <video ref={preview} src={src.url} playsInline muted={muted} onClick={(e) => (e.currentTarget.paused ? void e.currentTarget.play() : e.currentTarget.pause())} />
            {caption.trim() && <span className="vs-caption">{caption}</span>}
          </div>
          {!src.recorded && src.duration > MIN_SECONDS + 0.2 && (
            <Trimmer duration={src.duration} start={start} end={end} thumbs={thumbs} onChange={(s, e) => (setStart(s), setEnd(e))} />
          )}
          <input className="vs-input" maxLength={200} placeholder="Write something on your video (optional)" aria-label="Text on the video" value={caption} onChange={(e) => setCaption(e.target.value)} />
          <div className="vs-info">
            <span aria-hidden="true">🗜️</span>
            <span>
              {src.recorded
                ? `Recorded light: ${mb(src.blob.size)} for ${clock(end - start)}`
                : lighterSize
                  ? `Made lighter: ${mb(src.blob.size)} → ${mb(lighterSize)}`
                  : `${clock(end - start)} kept. It is made lighter before sending (${mb(src.blob.size)} now).`}
            </span>
          </div>
          <button className="btn btn-lg btn-block vs-send" onClick={share} disabled={!!work || end - start < MIN_SECONDS}>
            <Icon name="send" size={18} /> Share for 24 h
          </button>
        </div>
      )}

      {work && (
        <div className="vs-work" role="status" aria-live="polite">
          <svg width="88" height="88" viewBox="0 0 88 88" aria-hidden="true">
            <circle cx="44" cy="44" r="38" stroke="rgba(255,255,255,0.2)" strokeWidth="7" fill="none" />
            <circle cx="44" cy="44" r="38" stroke="#F0743E" strokeWidth="7" fill="none" strokeDasharray="238.8" strokeDashoffset={238.8 * (1 - work.p)} strokeLinecap="round" transform="rotate(-90 44 44)" />
          </svg>
          <b>
            {work.label} {work.p > 0 ? `${Math.round(work.p * 100)}%` : ''}
          </b>
          <span className="small" style={{ opacity: 0.8 }}>
            {work.label.startsWith('Making') ? 'Keep Memoo open, it takes about as long as the video.' : 'Almost there…'}
          </span>
          <button className="btn" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff' }} onClick={close}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

/** Pick the part to keep: drag the handles or the whole window. Max 30 seconds. */
function Trimmer({ duration, start, end, thumbs, onChange }: { duration: number; start: number; end: number; thumbs: string[]; onChange: (s: number, e: number) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: 'l' | 'r' | 'm'; x: number; s: number; e: number } | null>(null);
  const pct = (t: number) => `${(t / duration) * 100}%`;
  const down = (kind: 'l' | 'r' | 'm') => (ev: RPointerEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
    (ev.target as Element).setPointerCapture?.(ev.pointerId);
    drag.current = { kind, x: ev.clientX, s: start, e: end };
  };
  const move = (ev: RPointerEvent) => {
    const d = drag.current;
    const w = bar.current?.getBoundingClientRect().width ?? 1;
    if (!d) return;
    const dt = ((ev.clientX - d.x) / w) * duration;
    let s = d.s;
    let e = d.e;
    if (d.kind === 'm') {
      const len = d.e - d.s;
      s = Math.min(Math.max(0, d.s + dt), duration - len);
      e = s + len;
    } else if (d.kind === 'l') {
      s = Math.min(Math.max(0, d.s + dt, d.e - MAX_STORY_SECONDS), d.e - MIN_SECONDS);
    } else {
      e = Math.max(Math.min(duration, d.e + dt, d.s + MAX_STORY_SECONDS), d.s + MIN_SECONDS);
    }
    onChange(Math.round(s * 10) / 10, Math.round(e * 10) / 10);
  };
  const up = () => (drag.current = null);
  return (
    <div className="vs-trim">
      <span className="row small" style={{ justifyContent: 'space-between', opacity: 0.85 }}>
        <span>
          Keep {clock(start)} to {clock(end)}
        </span>
        <b>{Math.round(end - start)} s</b>
      </span>
      <div ref={bar} className="vs-strip" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="vs-frames">
          {thumbs.length ? thumbs.map((t, i) => <img key={i} src={t} alt="" draggable={false} />) : <span className="vs-frames-empty" />}
        </div>
        <span className="vs-dim" style={{ left: 0, width: pct(start) }} />
        <span className="vs-dim" style={{ left: pct(end), right: 0 }} />
        <span className="vs-win" style={{ left: pct(start), width: pct(end - start) }} onPointerDown={down('m')} aria-hidden="true">
          <span className="vs-handle l" onPointerDown={down('l')} />
          <span className="vs-handle r" onPointerDown={down('r')} />
        </span>
      </div>
      {duration > MAX_STORY_SECONDS && <span className="small" style={{ opacity: 0.7 }}>Stories are up to {MAX_STORY_SECONDS} seconds: slide the yellow box to pick the best part.</span>}
    </div>
  );
}
