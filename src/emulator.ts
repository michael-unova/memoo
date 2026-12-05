import { connectAuthEmulator, signInWithEmailAndPassword, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, type Firestore } from 'firebase/firestore';
import { connectDatabaseEmulator, type Database } from 'firebase/database';
import { connectStorageEmulator, type FirebaseStorage } from 'firebase/storage';

/** Development only: wires the app to the local emulators and exposes a test sign-in. */
export function useEmulators(auth: Auth, db: Firestore, rtdb: Database, storage: FirebaseStorage): void {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  (window as unknown as { __signIn: (e: string, p: string) => Promise<unknown> }).__signIn = (e, p) => signInWithEmailAndPassword(auth, e, p);
}
