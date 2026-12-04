import { useState } from 'react';
import { GoogleAuthProvider, signInWithCredential, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { hasPlugin, isNativeApp } from '../lib/native';
import { auth, googleProviderFor } from '../firebase';
import { LogoMark } from '../components/Logo';
import { errorText } from '../data/util';

function GoogleG() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
      <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.2-8.5 2.2-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

function readBye(): string | null {
  try {
    return sessionStorage.getItem('memoo.bye');
  } catch {
    return null;
  }
}

export function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bye] = useState(readBye);

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      sessionStorage.removeItem('memoo.bye');
    } catch {
      // ignore
    }
    if (isNativeApp && hasPlugin('FirebaseAuthentication')) {
      // Android app: the phone's own Google account picker, then the same Firebase sign-in as the web app.
      try {
        const res = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
        const idToken = res.credential?.idToken;
        if (!idToken) throw new Error('Google did not return an account. Try again.');
        await signInWithCredential(auth, GoogleAuthProvider.credential(idToken, res.credential?.accessToken));
      } catch (e) {
        const msg = (e as { message?: string }).message ?? '';
        setError(/cancel/i.test(msg) ? null : errorText(e));
        setBusy(false);
      }
      return;
    }
    try {
      // After signing out, let the person pick an account; otherwise sign in with one tap.
      await signInWithPopup(auth, googleProviderFor(bye !== null));
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(auth, googleProviderFor(bye !== null));
        return;
      }
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <main className="splash">
      {bye !== null ? (
        <div className="center fade-in">
          <LogoMark size={110} />
          <h1 style={{ margin: 0, fontFamily: 'var(--display)', fontSize: 32, letterSpacing: -1, lineHeight: 1.1 }}>
            See you soon{bye ? ',' : ''}
            {bye && <br />}
            {bye}
          </h1>
          <p style={{ margin: 0, fontSize: 15, color: '#A9AEBB', lineHeight: 1.5 }}>
            You're signed out. Everything is saved
            <br />
            and waiting for you.
          </p>
        </div>
      ) : (
        <div className="center">
          <LogoMark size={150} />
          <h1 style={{ margin: 0, fontFamily: 'var(--display)', fontSize: 52, letterSpacing: -2, lineHeight: 1 }}>memoo</h1>
          <p style={{ margin: 0, fontSize: 16, color: '#A9AEBB', lineHeight: 1.5 }}>
            Have fun and live
            <br />
            before you die.
          </p>
        </div>
      )}
      <div style={{ width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {error && (
          <p role="alert" style={{ margin: 0, color: '#FCA5A5', fontSize: 14, textAlign: 'center' }}>
            {error}
          </p>
        )}
        <button className="btn btn-lg btn-block" style={{ background: '#FFFDF9', color: '#1B1F2A' }} onClick={go} disabled={busy}>
          <GoogleG />
          {busy ? 'Opening Google' : bye !== null ? 'Sign in again' : 'Continue with Google'}
        </button>
        <p style={{ margin: 0, fontSize: 12, color: '#A9AEBB', textAlign: 'center' }}>For our team only. Not an official company app.</p>
      </div>
    </main>
  );
}
