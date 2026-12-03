import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { deleteToken, getMessaging, getToken, isSupported } from 'firebase/messaging';
import { app, db, vapidKey } from '../firebase';

const TOKEN_KEY = 'memoo.fcmToken';

export function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export type PushState = 'unsupported' | 'needs-install' | 'blocked' | 'off' | 'on';

export async function pushState(): Promise<PushState> {
  if (isIos() && !isStandalone()) return 'needs-install';
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !vapidKey) return 'unsupported';
  if (!(await isSupported().catch(() => false))) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission === 'granted' && localStorage.getItem(TOKEN_KEY)) return 'on';
  return 'off';
}

async function saveToken(uid: string): Promise<void> {
  const registration = await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration: registration });
  if (!token) throw new Error('Could not turn on notifications');
  const previous = localStorage.getItem(TOKEN_KEY);
  if (previous && previous !== token) await deleteDoc(doc(db, 'users', uid, 'tokens', previous)).catch(() => undefined);
  await setDoc(doc(db, 'users', uid, 'tokens', token), {
    createdAt: serverTimestamp(),
    platform: isIos() ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'web',
  });
  localStorage.setItem(TOKEN_KEY, token);
}

/** Must be called from a tap (iPhone only allows the permission prompt after a user action). */
export async function enablePush(uid: string): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications were not allowed');
  await saveToken(uid);
}

/** Refreshes the token silently when permission was already granted. */
export async function refreshPush(uid: string): Promise<void> {
  if ((await pushState()) === 'unsupported') return;
  if (Notification.permission !== 'granted') return;
  await saveToken(uid).catch(() => undefined);
}

export async function disablePush(uid: string): Promise<void> {
  const token = localStorage.getItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
  if (token) await deleteDoc(doc(db, 'users', uid, 'tokens', token)).catch(() => undefined);
  await deleteToken(getMessaging(app)).catch(() => undefined);
}
