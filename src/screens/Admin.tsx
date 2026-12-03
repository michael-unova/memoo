import { useEffect, useState } from 'react';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { BackButton, Empty } from '../components/ui';
import { getInviteCode, removeMember, setInviteCode, setRole } from '../data/users';
import { uploadSound } from '../data/sounds';
import { Bubbles } from '../components/Loader';
import { errorText } from '../data/util';
import type { Role } from '../data/types';

const ROLE_LABEL: Record<Role, string> = { member: 'Member', lead: 'Team lead', admin: 'Admin' };

export function Admin() {
  const me = useMe();
  const { members, toast } = useApp();
  const [code, setCode] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [song, setSong] = useState<File | null>(null);
  const [songTitle, setSongTitle] = useState('');
  const [songArtist, setSongArtist] = useState('');
  const [songSource, setSongSource] = useState('Pixabay');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (me.role !== 'admin') return;
    getInviteCode()
      .then((c) => setCode(c))
      .catch((e) => toast(errorText(e)))
      .finally(() => setLoaded(true));
  }, [me.role, toast]);

  if (me.role !== 'admin') {
    return (
      <main className="screen">
        <header className="topbar">
          <BackButton />
          <h1>Team admin</h1>
        </header>
        <Empty title="Only admins can open this page" />
      </main>
    );
  }

  const saveCode = async () => {
    if (code.trim().length < 4) return toast('Use at least 4 characters');
    try {
      await setInviteCode(code);
      toast('Invite code saved. Share it with new colleagues.');
    } catch (e) {
      toast(errorText(e));
    }
  };

  return (
    <main className="screen">
      <header className="topbar">
        <BackButton />
        <h1>Team admin</h1>
      </header>
      <div className="pad stack">
        <div className="card stack">
          <div className="field">
            <label htmlFor="invite">Invite code</label>
            <div className="row">
              <input id="invite" className="input grow" value={code} disabled={!loaded} onChange={(e) => setCode(e.target.value)} />
              <button className="btn btn-primary" onClick={saveCode} disabled={!loaded}>
                Save
              </button>
            </div>
            <span className="hint">New colleagues need this code to join. Change it if it leaks; people already in stay in.</span>
          </div>
        </div>

        <div className="card stack">
          <strong>Free music library</strong>
          <span className="hint">Add royalty-free tracks everyone can put on photos and stories (for example from pixabay.com/music). Only add music whose licence allows it.</span>
          <input type="file" accept="audio/*" aria-label="Track file" onChange={(e) => setSong(e.target.files?.[0] ?? null)} />
          <input className="input" placeholder="Track title" aria-label="Track title" maxLength={80} value={songTitle} onChange={(e) => setSongTitle(e.target.value)} />
          <div className="row">
            <input className="input grow" placeholder="Artist" aria-label="Artist" maxLength={60} value={songArtist} onChange={(e) => setSongArtist(e.target.value)} />
            <input className="input grow" placeholder="Source" aria-label="Source" maxLength={120} value={songSource} onChange={(e) => setSongSource(e.target.value)} />
          </div>
          <button
            className="btn btn-dark btn-block"
            disabled={uploading}
            onClick={async () => {
              if (!song || !songTitle.trim()) return toast('Choose a file and a title');
              setUploading(true);
              try {
                await uploadSound(me.uid, { file: song, title: songTitle, artist: songArtist, kind: 'library', source: songSource });
                setSong(null);
                setSongTitle('');
                setSongArtist('');
                toast('Track added to the library');
              } catch (e) {
                toast(errorText(e));
              } finally {
                setUploading(false);
              }
            }}
          >
            {uploading ? <Bubbles size={28} a="#fff" b="#F0743E" /> : 'Add to library'}
          </button>
        </div>

        <div className="section-label">{members.length} members</div>
        <div className="list">
          {members.map((m) => (
            <div key={m.uid} className="list-item">
              <Avatar member={m} size={40} />
              <div className="grow">
                <div className="title">{m.preferredName}</div>
                <div className="sub">@{m.nickname}</div>
              </div>
              {m.uid === me.uid ? (
                <span className="small muted">You</span>
              ) : (
                <>
                  <label className="sr-only" htmlFor={`role-${m.uid}`}>
                    Role of {m.preferredName}
                  </label>
                  <select
                    id={`role-${m.uid}`}
                    className="select"
                    style={{ width: 'auto', height: 38, fontSize: 13, padding: '0 8px' }}
                    value={m.role}
                    onChange={(e) => setRole(m.uid, e.target.value as Role).catch((err) => toast(errorText(err)))}
                  >
                    {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </option>
                    ))}
                  </select>
                  <button
                    className="btn btn-danger"
                    style={{ height: 38, padding: '0 10px', fontSize: 13 }}
                    onClick={() => {
                      if (window.confirm(`Remove ${m.preferredName} from Memoo? They will lose access right away.`)) {
                        removeMember(m.uid)
                          .then(() => toast(`${m.preferredName} was removed`))
                          .catch((err) => toast(errorText(err)));
                      }
                    }}
                  >
                    Remove
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
