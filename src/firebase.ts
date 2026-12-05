import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, browserLocalPersistence, browserPopupRedirectResolver, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { getDatabase } from 'firebase/database';
import { getStorage } from 'firebase/storage';
import { useEmulators } from './emulator';

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string,
  databaseURL: env.VITE_FIREBASE_DATABASE_URL as string,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string,
  appId: env.VITE_FIREBASE_APP_ID as string,
};

export const vapidKey = (env.VITE_FIREBASE_VAPID_KEY as string | undefined) ?? '';

export const configMissing = Object.entries(firebaseConfig)
  .filter(([, v]) => !v)
  .map(([k]) => k);

export const app = initializeApp(firebaseConfig);
// Stay signed in on this phone until the person signs out: kept in IndexedDB, with localStorage as a backup.
export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  popupRedirectResolver: browserPopupRedirectResolver,
});
/** Google sign-in. With chooseAccount, Google shows the account list even if one account is already signed in. */
export function googleProviderFor(chooseAccount = false): GoogleAuthProvider {
  const p = new GoogleAuthProvider();
  if (chooseAccount) p.setCustomParameters({ prompt: 'select_account' });
  return p;
}
export const googleProvider = googleProviderFor(false);

/** Asks the browser to keep Memoo's data (and so the sign-in) instead of clearing it when space is low. */
export function keepStorage(): void {
  try {
    void navigator.storage?.persist?.();
  } catch {
    // not supported: nothing to do
  }
}

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
export const rtdb = getDatabase(app);
export const storage = getStorage(app);

// Local testing only: `VITE_USE_EMULATOR=1 npm run dev` talks to the Firebase emulators instead of the real project.
if (env.DEV && env.VITE_USE_EMULATOR === '1') useEmulators(auth, db, rtdb, storage);
