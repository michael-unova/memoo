export const MAX_VOICE_SECONDS = 120;

const CANDIDATES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];

/** Prefer MP4/AAC so the note plays on iPhone and Android alike. */
export function pickVoiceMime(isSupported: (t: string) => boolean): string | null {
  for (const t of CANDIDATES) if (isSupported(t)) return t;
  return null;
}

export function extForMime(mime: string): string {
  if (mime.startsWith('audio/mp4') || mime.startsWith('audio/aac')) return 'm4a';
  if (mime.startsWith('audio/webm')) return 'webm';
  if (mime.startsWith('audio/ogg')) return 'ogg';
  return 'audio';
}

export function baseMime(mime: string): string {
  return mime.split(';')[0];
}

export interface VoiceResult {
  blob: Blob;
  seconds: number;
  contentType: string;
  ext: string;
  peaks: number[];
}

export function canRecordVoice(): boolean {
  return typeof window !== 'undefined' && 'MediaRecorder' in window && !!navigator.mediaDevices?.getUserMedia;
}

/** Records the microphone, collecting 32 loudness peaks for the waveform. */
export class VoiceRecorder {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private levels: number[] = [];
  private timer: number | null = null;
  private stopTimer: number | null = null;
  private mime = '';
  onLevel: ((level: number, seconds: number) => void) | null = null;
  onAutoStop: (() => void) | null = null;

  async start(): Promise<void> {
    if (!canRecordVoice()) throw new Error('Voice notes are not supported on this browser');
    const mime = pickVoiceMime((t) => MediaRecorder.isTypeSupported(t));
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    this.recorder = mime ? new MediaRecorder(this.stream, { mimeType: mime, audioBitsPerSecond: 48000 }) : new MediaRecorder(this.stream);
    this.mime = this.recorder.mimeType || mime || 'audio/webm';
    this.chunks = [];
    this.levels = [];
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new Ctx();
      const src = this.audioCtx.createMediaStreamSource(this.stream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 512;
      src.connect(this.analyser);
    } catch {
      this.analyser = null;
    }
    this.recorder.start(250);
    this.startedAt = performance.now();
    const buf = new Uint8Array(256);
    this.timer = window.setInterval(() => {
      let level = 0.15;
      if (this.analyser) {
        this.analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        level = Math.min(1, Math.sqrt(sum / buf.length) * 4);
      }
      this.levels.push(level);
      this.onLevel?.(level, this.elapsed());
    }, 100);
    this.stopTimer = window.setTimeout(() => this.onAutoStop?.(), MAX_VOICE_SECONDS * 1000);
  }

  elapsed(): number {
    return this.startedAt ? (performance.now() - this.startedAt) / 1000 : 0;
  }

  private cleanup(): void {
    if (this.timer) window.clearInterval(this.timer);
    if (this.stopTimer) window.clearTimeout(this.stopTimer);
    this.timer = null;
    this.stopTimer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.audioCtx?.close().catch(() => undefined);
    this.audioCtx = null;
    this.analyser = null;
  }

  stop(): Promise<VoiceResult> {
    const rec = this.recorder;
    if (!rec) return Promise.reject(new Error('Not recording'));
    const seconds = this.elapsed();
    return new Promise((resolve, reject) => {
      rec.onstop = () => {
        this.cleanup();
        const contentType = baseMime(this.mime);
        const blob = new Blob(this.chunks, { type: contentType });
        if (blob.size === 0) {
          reject(new Error('Nothing was recorded'));
          return;
        }
        resolve({ blob, seconds, contentType, ext: extForMime(this.mime), peaks: downsample(this.levels, 32) });
      };
      rec.stop();
    });
  }

  cancel(): void {
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.onstop = null;
      this.recorder.stop();
    }
    this.cleanup();
    this.chunks = [];
  }
}

export function downsample(levels: number[], count: number): number[] {
  if (levels.length === 0) return Array.from({ length: count }, () => 0.2);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const from = Math.floor((i * levels.length) / count);
    const to = Math.max(from + 1, Math.floor(((i + 1) * levels.length) / count));
    const slice = levels.slice(from, to);
    const max = slice.length ? Math.max(...slice) : 0;
    out.push(Math.round(Math.max(0.1, Math.min(1, max)) * 100) / 100);
  }
  return out;
}
