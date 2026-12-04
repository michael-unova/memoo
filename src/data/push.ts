import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { deleteToken, getMessaging, getToken, isSupported } from 'firebase/messaging';
import { FirebaseMessaging } from '@capacitor-firebase/messaging';
import { app, db, vapidKey } from '../firebase';
import { hasPlugin, isNativeApp } from '../lib/native';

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

/* In the Android app, notifications come through the phone's own Firebase service, not the browser. */
const nativePush = () => hasPlugin('FirebaseMessaging');
let channelsReady = false;

async function nativeChannels(): Promise<void> {
  if (channelsReady) return;
  channelsReady = true;
  await FirebaseMessaging.createChannel({ id: 'memoo', name: 'Messages and posts', description: 'Chats, posts, comments and invitations', importance: 4, visibility: 1, vibration: true, lights: true, lightColor: '#0E7C66' }).catch(() => undefined);
  await FirebaseMessaging.createChannel({ id: 'urgent', name: 'Urgent posts', description: 'Urgent news from your leads', importance: 5, visibility: 1, vibration: true, lights: true, lightColor: '#DC2626' }).catch(() => undefined);
}

async function saveNativeToken(uid: string): Promise<void> {
  await nativeChannels();
  const { token } = await FirebaseMessaging.getToken();
  if (!token) throw new Error('Could not turn on notifications');
  const previous = localStorage.getItem(TOKEN_KEY);
  if (previous && previous !== token) await deleteDoc(doc(db, 'users', uid, 'tokens', previous)).catch(() => undefined);
  await setDoc(doc(db, 'users', uid, 'tokens', token), { createdAt: serverTimestamp(), platform: 'android-app' });
  localStorage.setItem(TOKEN_KEY, token);
}

export async function pushState(): Promise<PushState> {
  if (isNativeApp) {
    if (!nativePush()) return 'unsupported';
    const { receive } = await FirebaseMessaging.checkPermissions();
    if (receive === 'denied') return 'blocked';
    if (receive === 'granted' && localStorage.getItem(TOKEN_KEY)) return 'on';
    return 'off';
  }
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
  if (isNativeApp) {
    if (!nativePush()) throw new Error('Notifications are not available in this version of the app');
    const { receive } = await FirebaseMessaging.requestPermissions();
    if (receive !== 'granted') throw new Error('Notifications were not allowed');
    await saveNativeToken(uid);
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications were not allowed');
  await saveToken(uid);
}

/** Refreshes the token silently when permission was already granted. */
export async function refreshPush(uid: string): Promise<void> {
  if (isNativeApp) {
    if (!nativePush()) return;
    const { receive } = await FirebaseMessaging.checkPermissions().catch(() => ({ receive: 'denied' as const }));
    // The app asks once by itself after sign-in, like other Android apps; later it only refreshes the token.
    if (receive === 'prompt' || receive === 'prompt-with-rationale') {
      if (localStorage.getItem('memoo.pushAsked')) return;
      localStorage.setItem('memoo.pushAsked', '1');
      await enablePush(uid).catch(() => undefined);
      return;
    }
    if (receive === 'granted') await saveNativeToken(uid).catch(() => undefined);
    return;
  }
  if ((await pushState()) === 'unsupported') return;
  if (Notification.permission !== 'granted') return;
  await saveToken(uid).catch(() => undefined);
}

export async function disablePush(uid: string): Promise<void> {
  const token = localStorage.getItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
  if (token) await deleteDoc(doc(db, 'users', uid, 'tokens', token)).catch(() => undefined);
  if (isNativeApp) {
    if (nativePush()) await FirebaseMessaging.deleteToken().catch(() => undefined);
    return;
  }
  await deleteToken(getMessaging(app)).catch(() => undefined);
}
