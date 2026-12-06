/* Video stories: everything runs on the phone so only a small file is ever uploaded. */

export const MAX_STORY_SECONDS = 30;
/** Long edge of the video we send (720p). */
export const VIDEO_EDGE = 1280;
export const VIDEO_BITRATE = 1_400_000;
export const AUDIO_BITRATE = 96_000;
/** Biggest original we accept when the phone cannot make it lighter. */
export const MAX_RAW_BYTES = 30 * 1024 * 1024;
export const VIDEO_ACCEPT = 'video/*,.mp4,.mov,.webm,.3gp,.m4v';

export interface VideoMeta {
  duration: number;
  width: number;
  height: number;
}

export interface Frame {
  blob: Blob;
  width: number;
  height: number;
}

/** Best container the phone can record to: mp4 first, so it also plays on iPhones. */
export function recorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return list.find((m) => {
    try {
      return MediaRecorder.isTypeSupported(m);
    } catch {
      return false;
    }
  }) ?? '';
}

export function baseMime(mime: string): string {
  return mime.split(';')[0] || 'video/mp4';
}

export function extOf(mime: string): string {
  const m = baseMime(mime);
  return m === 'video/webm' ? 'webm' : m === 'video/quicktime' ? 'mov' : 'mp4';
}

export function canMakeLighter(): boolean {
  if (!recorderMime()) return false;
  const c = document.createElement('canvas') as HTMLCanvasElement & { captureStream?: unknown };
  return typeof c.captureStream === 'function';
}

export function fitVideo(w: number, h: number, edge = VIDEO_EDGE): { width: number; height: number } {
  if (!w || !h) return { width: 720, height: 1280 };
  const s = Math.min(1, edge / Math.max(w, h));
  // Encoders want even sizes.
  return { width: Math.max(2, Math.round((w * s) / 2) * 2), height: Math.max(2, Math.round((h * s) / 2) * 2) };
}

function waitFor(el: HTMLMediaElement, ev: string, ms = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = window.setTimeout(() => (cleanup(), reject(new Error('This video could not be read on this phone.'))), ms);
    const ok = () => (cleanup(), resolve());
    const bad = () => (cleanup(), reject(new Error('This video could not be read on this phone.')));
    const cleanup = () => {
      window.clearTimeout(t);
      el.removeEventListener(ev, ok);
      el.removeEventListener('error', bad);
    };
    el.addEventListener(ev, ok, { once: true });
    el.addEventListener('error', bad, { once: true });
  });
}

function makeVideo(url: string): HTMLVideoElement {
  const v = document.createElement('video');
  v.preload = 'auto';
  v.playsInline = true;
  v.muted = true;
  v.crossOrigin = 'anonymous';
  v.src = url;
  return v;
}

/** Reads duration and size. Fixes the "Infinity" duration of some recorded webm files. */
export async function probeVideo(url: string): Promise<VideoMeta> {
  const v = makeVideo(url);
  try {
    if (v.readyState < 1) await waitFor(v, 'loadedmetadata');
    let duration = v.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      v.currentTime = 1e7;
      await waitFor(v, 'seeked', 8000).catch(() => undefined);
      duration = v.duration;
      if (!Number.isFinite(duration)) duration = 0;
    }
    return { duration, width: v.videoWidth, height: v.videoHeight };
  } finally {
    v.removeAttribute('src');
    v.load();
  }
}

async function seek(v: HTMLVideoElement, t: number): Promise<void> {
  if (Math.abs(v.currentTime - t) < 0.01 && v.readyState >= 2) return;
  v.currentTime = t;
  await waitFor(v, 'seeked', 8000);
}

function drawFrame(v: HTMLVideoElement, edge: number): HTMLCanvasElement {
  const { width, height } = fitVideo(v.videoWidth, v.videoHeight, edge);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  c.getContext('2d')!.drawImage(v, 0, 0, width, height);
  return c;
}

function toJpeg(c: HTMLCanvasElement, q = 0.82): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read the video picture'))), 'image/jpeg', q));
}

/** A still picture of the video, used as the cover while it loads and in chat replies. */
export async function posterAt(url: string, t: number): Promise<Frame> {
  const v = makeVideo(url);
  try {
    if (v.readyState < 2) await waitFor(v, 'loadeddata');
    await seek(v, Math.max(0.05, t)).catch(() => undefined);
    const c = drawFrame(v, 1080);
    return { blob: await toJpeg(c), width: c.width, height: c.height };
  } finally {
    v.removeAttribute('src');
    v.load();
  }
}

export async function posterFromElement(v: HTMLVideoElement, mirror = false): Promise<Frame> {
  const c = drawFrame(v, 1080);
  if (mirror) {
    const m = document.createElement('canvas');
    m.width = c.width;
    m.height = c.height;
    const ctx = m.getContext('2d')!;
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(c, 0, 0);
    return { blob: await toJpeg(m), width: m.width, height: m.height };
  }
  return { blob: await toJpeg(c), width: c.width, height: c.height };
}

/** Small pictures for the trim bar. */
export async function thumbStrip(url: string, duration: number, count = 8): Promise<string[]> {
  const v = makeVideo(url);
  const out: string[] = [];
  try {
    if (v.readyState < 2) await waitFor(v, 'loadeddata');
    for (let i = 0; i < count; i++) {
      await seek(v, Math.min(duration - 0.05, ((i + 0.5) * duration) / count)).catch(() => undefined);
      out.push(drawFrame(v, 160).toDataURL('image/jpeg', 0.6));
    }
  } finally {
    v.removeAttribute('src');
    v.load();
  }
  return out;
}

export interface Lighter {
  blob: Blob;
  mime: string;
  width: number;
  height: number;
  duration: number;
}

/**
 * Re-encodes [start, end] of a video at 720p and a low bitrate, in real time.
 * The picture is drawn on a canvas and the sound is taken through Web Audio, so nothing plays out loud.
 */
export async function makeLighter(url: string, start: number, end: number, onProgress: (p: number) => void, signal?: AbortSignal): Promise<Lighter> {
  const mime = recorderMime();
  if (!mime || !canMakeLighter()) throw new Error('unsupported');
  const v = document.createElement('video');
  v.playsInline = true;
  v.preload = 'auto';
  v.crossOrigin = 'anonymous';
  v.src = url;
  if (v.readyState < 2) await waitFor(v, 'loadeddata');
  const { width, height } = fitVideo(v.videoWidth, v.videoHeight);
  const canvas = document.createElement('canvas') as HTMLCanvasElement & { captureStream(fps?: number): MediaStream };
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const stream = canvas.captureStream(30);

  let audio: AudioContext | null = null;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AC) {
      audio = new AC();
      const src = audio.createMediaElementSource(v);
      const dest = audio.createMediaStreamDestination();
      src.connect(dest);
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      await audio.resume().catch(() => undefined);
    } else v.muted = true;
  } catch {
    v.muted = true;
  }

  await seek(v, start);
  ctx.drawImage(v, 0, 0, width, height);
  const chunks: Blob[] = [];
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: VIDEO_BITRATE, audioBitsPerSecond: AUDIO_BITRATE });
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((res) => (rec.onstop = () => res()));

  let raf = 0;
  const vfc = (v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }).requestVideoFrameCallback?.bind(v);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    v.pause();
    cancelAnimationFrame(raf);
    if (rec.state !== 'inactive') rec.stop();
  };
  const draw = () => {
    if (done) return;
    ctx.drawImage(v, 0, 0, width, height);
    onProgress(Math.min(1, Math.max(0, (v.currentTime - start) / Math.max(0.1, end - start))));
    if (v.currentTime >= end || v.ended) return finish();
    if (vfc) vfc(draw);
    else raf = requestAnimationFrame(draw);
  };
  signal?.addEventListener('abort', finish);
  v.addEventListener('ended', finish);
  const guard = window.setTimeout(finish, (end - start + 20) * 1000);

  rec.start(1000);
  try {
    await v.play();
  } catch {
    // Sound blocked: carry on without it.
    v.muted = true;
    await v.play();
  }
  if (vfc) vfc(draw);
  else raf = requestAnimationFrame(draw);
  await stopped;
  window.clearTimeout(guard);
  stream.getTracks().forEach((t) => t.stop());
  await audio?.close().catch(() => undefined);
  v.removeAttribute('src');
  v.load();
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  onProgress(1);
  const blob = new Blob(chunks, { type: baseMime(mime) });
  if (blob.size < 1000) throw new Error('unsupported');
  return { blob, mime: baseMime(mime), width, height, duration: end - start };
}

export function mb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

export function clock(s: number): string {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}
