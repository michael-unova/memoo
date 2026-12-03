import { useCallback, useEffect, useRef, useState } from 'react';
import { VoiceRecorder, canRecordVoice, type VoiceResult } from '../lib/voice';

export function useRecorder(onError: (msg: string) => void) {
  const rec = useRef<VoiceRecorder | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);

  useEffect(() => () => rec.current?.cancel(), []);

  const start = useCallback(
    async (onAutoStop?: () => void) => {
      if (!canRecordVoice()) {
        onError('Voice notes are not supported on this browser.');
        return false;
      }
      const r = new VoiceRecorder();
      r.onLevel = (l, s) => {
        setLevel(l);
        setSeconds(s);
      };
      r.onAutoStop = () => onAutoStop?.();
      try {
        await r.start();
      } catch (e) {
        const name = (e as { name?: string }).name;
        onError(name === 'NotAllowedError' ? 'Allow the microphone to record a voice note.' : 'Could not start recording.');
        return false;
      }
      rec.current = r;
      setSeconds(0);
      setRecording(true);
      return true;
    },
    [onError],
  );

  const stop = useCallback(async (): Promise<VoiceResult | null> => {
    const r = rec.current;
    rec.current = null;
    setRecording(false);
    if (!r) return null;
    try {
      const out = await r.stop();
      if (out.seconds < 0.8) {
        onError('Too short. Record a little longer.');
        return null;
      }
      return out;
    } catch {
      onError('Nothing was recorded.');
      return null;
    }
  }, [onError]);

  const cancel = useCallback(() => {
    rec.current?.cancel();
    rec.current = null;
    setRecording(false);
  }, []);

  return { recording, seconds, level, start, stop, cancel };
}
