import { useEffect, useRef, useState } from 'react';
import { PHOTO_ACCEPT, snapshotFiles } from '../lib/media';
import { useNavigate } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { BackButton } from '../components/ui';
import { isHandleFree, updateProfile, uploadAvatar } from '../data/users';
import { errorText } from '../data/util';
import { handleError, normalizeHandle, preferredNameError } from '../lib/ids';

export function EditProfile() {
  const me = useMe();
  const { toast } = useApp();
  const nav = useNavigate();
  const [preferredName, setPreferredName] = useState(me.preferredName);
  const [nickname, setNickname] = useState(me.nickname);
  const [bio, setBio] = useState(me.bio);
  const [photoURL, setPhotoURL] = useState(me.photoURL);
  const [taken, setTaken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const nameErr = preferredNameError(preferredName);
  const handleErr = handleError(nickname);

  useEffect(() => {
    if (handleErr || normalizeHandle(nickname) === me.handleLower) {
      setTaken(false);
      return;
    }
    const t = window.setTimeout(() => {
      isHandleFree(nickname, me.uid)
        .then((free) => setTaken(!free))
        .catch(() => setTaken(false));
    }, 400);
    return () => window.clearTimeout(t);
  }, [nickname, handleErr, me.handleLower, me.uid]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      setPhotoURL(await uploadAvatar(me.uid, f));
    } catch (e) {
      toast(errorText(e));
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (nameErr || handleErr || taken) return;
    setBusy(true);
    try {
      await updateProfile(me, { preferredName, nickname, bio, photoURL });
      toast('Profile saved');
      nav('/me', { replace: true });
    } catch (e) {
      toast(errorText(e));
      setBusy(false);
    }
  };

  return (
    <main className="screen no-nav">
      <header className="topbar">
        <BackButton to="/me" />
        <h1>Edit profile</h1>
        <button className="btn btn-primary" style={{ height: 40 }} onClick={save} disabled={busy || uploading || !!nameErr || !!handleErr || taken}>
          Save
        </button>
      </header>
      <div className="pad stack" style={{ gap: 18 }}>
        <div className="row" style={{ gap: 16 }}>
          <button onClick={() => fileInput.current?.click()} style={{ border: 0, background: 'none', padding: 0, position: 'relative' }} aria-label="Change profile photo">
            <Avatar name={preferredName} photoURL={photoURL} size={88} />
            <span className="icon-btn" style={{ position: 'absolute', right: -4, bottom: -4, width: 34, height: 34, background: 'var(--teal)', color: '#fff' }}>
              <Icon name="camera" size={17} />
            </span>
          </button>
          <span className="small muted">{uploading ? 'Uploading…' : 'Tap to change your photo'}</span>
          <input ref={fileInput} type="file" accept={PHOTO_ACCEPT} hidden onChange={async (e) => pick((await snapshotFiles(e.target.files))[0])} />
        </div>
        <div className="field">
          <label htmlFor="e-name">Preferred name</label>
          <input id="e-name" className="input" maxLength={30} value={preferredName} onChange={(e) => setPreferredName(e.target.value)} />
          {nameErr && <span className="error-text">{nameErr}</span>}
        </div>
        <div className="field">
          <label htmlFor="e-nick">Nickname</label>
          <div style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: 14, top: 13, color: 'var(--muted)' }}>@</span>
            <input id="e-nick" className="input" style={{ paddingLeft: 30 }} maxLength={21} autoCapitalize="none" value={nickname} onChange={(e) => setNickname(e.target.value.replace(/\s/g, ''))} />
          </div>
          {handleErr ? <span className="error-text">{handleErr}</span> : taken ? <span className="error-text">This nickname is taken</span> : null}
        </div>
        <div className="field">
          <label htmlFor="e-bio">About you</label>
          <input id="e-bio" className="input" maxLength={160} value={bio} onChange={(e) => setBio(e.target.value)} />
        </div>
      </div>
    </main>
  );
}
