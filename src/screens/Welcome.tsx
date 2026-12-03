import { useEffect, useRef, useState } from 'react';
import { PHOTO_ACCEPT, snapshotFiles } from '../lib/media';
import { useApp } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Wordmark } from '../components/Logo';
import { Icon } from '../components/Icon';
import { createProfile, isHandleFree, uploadAvatar } from '../data/users';
import { errorText } from '../data/util';
import { handleError, normalizeHandle, preferredNameError } from '../lib/ids';

function suggestHandle(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 16);
  return base.length >= 3 ? base : `${base}team`.slice(0, 16);
}

export function Welcome() {
  const { user, logout } = useApp();
  const first = (user?.displayName ?? '').split(' ')[0] ?? '';
  const [code, setCode] = useState('');
  const [preferredName, setPreferredName] = useState(first);
  const [nickname, setNickname] = useState(suggestHandle(first));
  const [photoURL, setPhotoURL] = useState<string | null>(user?.photoURL ?? null);
  const [bio, setBio] = useState('');
  const [handleState, setHandleState] = useState<'idle' | 'checking' | 'free' | 'taken'>('idle');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const nameErr = preferredNameError(preferredName);
  const handleErr = handleError(nickname);

  useEffect(() => {
    if (!user || handleErr) {
      setHandleState('idle');
      return;
    }
    setHandleState('checking');
    const t = window.setTimeout(() => {
      isHandleFree(nickname, user.uid)
        .then((free) => setHandleState(free ? 'free' : 'taken'))
        .catch(() => setHandleState('idle'));
    }, 400);
    return () => window.clearTimeout(t);
  }, [nickname, handleErr, user]);

  const pickPhoto = async (f: File | undefined) => {
    if (!f || !user) return;
    setUploading(true);
    setError(null);
    try {
      setPhotoURL(await uploadAvatar(user.uid, f));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    if (!code.trim()) return setError('Enter the team invite code');
    if (nameErr || handleErr) return setError(nameErr ?? handleErr);
    if (handleState === 'taken') return setError('This nickname is already taken');
    setBusy(true);
    try {
      await createProfile(user.uid, { inviteCode: code, preferredName, nickname, photoURL, bio });
    } catch (err) {
      const denied = (err as { code?: string }).code === 'permission-denied';
      setError(denied ? 'The invite code is wrong, or this nickname was just taken. Check and try again.' : errorText(err));
      setBusy(false);
    }
  };

  return (
    <main className="screen no-nav" style={{ padding: 'calc(var(--safe-top) + 20px) 20px 32px' }}>
      <form className="stack" onSubmit={submit} style={{ maxWidth: 480, width: '100%', margin: '0 auto', gap: 18 }}>
        <Wordmark size={30} />
        <div>
          <h1 className="title-lg">Welcome to the team</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>Set up your profile. It takes one minute.</p>
        </div>

        <div className="row" style={{ gap: 16 }}>
          <button type="button" onClick={() => fileInput.current?.click()} style={{ border: 0, background: 'none', padding: 0, position: 'relative' }} aria-label="Choose profile photo">
            <Avatar name={preferredName || 'You'} photoURL={photoURL} size={84} />
            <span className="icon-btn" style={{ position: 'absolute', right: -4, bottom: -4, width: 34, height: 34, background: 'var(--teal)', color: '#fff' }}>
              <Icon name="camera" size={17} />
            </span>
          </button>
          <div className="grow small muted">{uploading ? 'Uploading photo…' : 'Everyone has a profile photo. Tap to choose yours.'}</div>
          <input ref={fileInput} type="file" accept={PHOTO_ACCEPT} hidden onChange={async (e) => pickPhoto((await snapshotFiles(e.target.files))[0])} />
        </div>

        <div className="field">
          <label htmlFor="code">Team invite code</label>
          <input id="code" className="input" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Ask your team for it" />
        </div>

        <div className="field">
          <label htmlFor="pname">Preferred name</label>
          <input id="pname" className="input" value={preferredName} maxLength={30} onChange={(e) => setPreferredName(e.target.value)} placeholder="What should we call you?" />
          {preferredName && nameErr && <span className="error-text">{nameErr}</span>}
        </div>

        <div className="field">
          <label htmlFor="nick">Nickname</label>
          <div style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: 14, top: 13, color: 'var(--muted)' }}>@</span>
            <input
              id="nick"
              className="input"
              style={{ paddingLeft: 30 }}
              value={nickname}
              maxLength={21}
              autoCapitalize="none"
              autoCorrect="off"
              onChange={(e) => setNickname(e.target.value.replace(/\s/g, ''))}
            />
          </div>
          {handleErr ? (
            <span className="error-text">{handleErr}</span>
          ) : handleState === 'taken' ? (
            <span className="error-text">@{normalizeHandle(nickname)} is taken</span>
          ) : handleState === 'free' ? (
            <span className="ok-text">@{normalizeHandle(nickname)} is yours</span>
          ) : (
            <span className="hint">Unique, used to mention you</span>
          )}
        </div>

        <div className="field">
          <label htmlFor="bio">About you (optional)</label>
          <input id="bio" className="input" maxLength={160} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Team Night Owls · Football on Saturdays" />
        </div>

        {error && (
          <div className="error-text" role="alert">
            {error}
          </div>
        )}

        <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={busy || uploading}>
          {busy ? 'Joining' : 'Join Memoo'}
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={logout}>
          Use another Google account
        </button>
      </form>
    </main>
  );
}
