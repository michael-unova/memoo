import { Timestamp } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../firebase';

export function ms(v: unknown): number | null {
  if (v instanceof Timestamp) return v.toMillis();
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object' && 'toMillis' in v && typeof (v as Timestamp).toMillis === 'function') {
    return (v as Timestamp).toMillis();
  }
  return null;
}

export function msMap(v: unknown): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  if (v && typeof v === 'object') {
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = ms(val);
  }
  return out;
}

export function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

export function strArr(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

export async function uploadBlob(path: string, blob: Blob, contentType: string): Promise<string> {
  const r = ref(storage, path);
  await uploadBytes(r, blob, { contentType, cacheControl: 'public, max-age=31536000' });
  return getDownloadURL(r);
}

export function errorText(err: unknown): string {
  if (err instanceof Error) {
    const code = (err as { code?: string }).code;
    if (code === 'permission-denied') return 'You are not allowed to do this.';
    if (code === 'unavailable') return 'You seem to be offline. Try again when you are connected.';
    if (code === 'auth/popup-closed-by-user') return 'Sign-in was cancelled.';
    if (code === 'auth/network-request-failed') return 'No connection. Check your internet and try again.';
    return err.message;
  }
  return 'Something went wrong. Please try again.';
}
