import { useEffect, useRef, useState } from 'react';
import { PlayIcon } from './Icon';
import { duration } from '../lib/time';
import type { VoiceRef } from '../data/types';

let current: HTMLAudioElement | null = null;

/** Voice note player with waveform. Only one note plays at a time. */
export function VoicePlayer({ voice }: { voice: VoiceRef }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const peaks = voice.peaks.length ? voice.peaks : Array.from({ length: 32 }, (_, i) => 0.3 + ((i * 37) % 10) / 20);

  useEffect(() => {
    const a = new Audio();
    a.preload = 'none';
    a.src = voice.url;
    const onTime = () => {
      const total = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : voice.seconds;
      setProgress(total > 0 ? Math.min(1, a.currentTime / total) : 0);
    };
    const onEnd = () => {
      setPlaying(false);
      setProgress(0);
    };
    const onPause = () => setPlaying(false);
    const onPlay = () => setPlaying(true);
    const onError = () => {
      setFailed(true);
      setPlaying(false);
    };
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('ended', onEnd);
    a.addEventListener('pause', onPause);
    a.addEventListener('play', onPlay);
    a.addEventListener('error', onError);
    audio.current = a;
    return () => {
      a.pause();
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('ended', onEnd);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('error', onError);
      if (current === a) current = null;
    };
  }, [voice.url, voice.seconds]);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (playing) {
      a.pause();
      return;
    }
    if (current && current !== a) current.pause();
    current = a;
    a.play().catch(() => setFailed(true));
  };

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const a = audio.current;
    if (!a) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const total = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : voice.seconds;
    a.currentTime = ratio * total;
    setProgress(ratio);
  };

  if (failed) {
    return (
      <a className="small" href={voice.url} target="_blank" rel="noreferrer">
        This voice note can't play here. Open it
      </a>
    );
  }

  const played = Math.round(progress * peaks.length);
  return (
    <div className="voice">
      <button className="play" onClick={toggle} aria-label={playing ? 'Pause voice note' : 'Play voice note'}>
        <PlayIcon playing={playing} />
      </button>
      <div className="wave" onClick={seek} role="presentation">
        {peaks.map((p, i) => (
          <span key={i} className={i < played ? 'played' : ''} style={{ height: `${Math.round(p * 100)}%` }} />
        ))}
      </div>
      <span className="time">{duration(playing || progress > 0 ? progress * voice.seconds : voice.seconds)}</span>
    </div>
  );
}
