import { useEffect, useState } from 'react';
import { useAsk } from '../components/Dialog';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { BackButton, Empty, Sheet, Spinner } from '../components/ui';
import { addGroupMembers, leaveGroup, renameGroup, watchConversation } from '../data/chat';
import { errorText } from '../data/util';
import type { Conversation } from '../data/types';

export function GroupInfo() {
  const { id = '' } = useParams();
  const me = useMe();
  const { memberById, members, toast } = useApp();
  const nav = useNavigate();
  const ask = useAsk();
  const [conv, setConv] = useState<Conversation | null | undefined>(undefined);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => watchConversation(id, setConv, () => setConv(null)), [id]);
  const currentName = conv?.name;
  useEffect(() => {
    if (currentName) setName(currentName);
  }, [currentName]);

  if (conv === undefined) return <Spinner />;
  if (!conv || conv.type !== 'group' || !conv.members.includes(me.uid)) {
    return (
      <main className="screen no-nav">
        <header className="topbar">
          <BackButton to="/chats" />
          <h1>Group</h1>
        </header>
        <Empty title="This group is not available" />
      </main>
    );
  }

  const isAdmin = conv.admins.includes(me.uid);
  const candidates = members.filter((m) => !conv.members.includes(m.uid));

  const add = async () => {
    if (picked.length === 0) return;
    setBusy(true);
    try {
      const names = picked.map((u) => memberById(u)?.preferredName ?? 'someone').join(', ');
      await addGroupMembers(conv.id, me.uid, picked, names);
      setPicked([]);
      setAdding(false);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const rename = async () => {
    if (!name.trim() || name.trim() === conv.name) return;
    try {
      await renameGroup(conv.id, me.uid, name);
      toast('Group renamed');
    } catch (e) {
      toast(errorText(e));
    }
  };

  const leave = async () => {
    if (!(await ask(`Leave "${conv.name}"?`, 'Leave', 'You will stop getting its messages.'))) return;
    try {
      await leaveGroup(conv.id, me.uid);
      nav('/chats', { replace: true });
    } catch (e) {
      toast(errorText(e));
    }
  };

  return (
    <main className="screen no-nav">
      <header className="topbar">
        <BackButton />
        <h1>Group info</h1>
      </header>
      <div className="pad stack">
        <div className="card stack" style={{ alignItems: 'center', textAlign: 'center' }}>
          {conv.photoURL ? (
            <Avatar name={conv.name} photoURL={conv.photoURL} size={84} />
          ) : (
            <span className="avatar" style={{ width: 84, height: 84, borderRadius: 26, background: 'var(--teal)', color: '#fff' }}>
              <Icon name="users" size={38} />
            </span>
          )}
          <strong style={{ fontFamily: 'var(--display)', fontSize: 22 }}>{conv.name}</strong>
          <span className="small muted">
            {conv.members.length} members · made by {memberById(conv.createdBy)?.preferredName ?? 'a former member'}
          </span>
        </div>

        {isAdmin && (
          <div className="card stack">
            <div className="field">
              <label htmlFor="rename">Group name</label>
              <div className="row">
                <input id="rename" className="input grow" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
                <button className="btn btn-primary" onClick={rename} disabled={!name.trim() || name.trim() === conv.name}>
                  Save
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="section-label">Members</div>
        <div className="list">
          <button className="list-item" onClick={() => setAdding(true)}>
            <span className="icon-btn" style={{ background: 'var(--teal-soft)', color: 'var(--teal)' }}>
              <Icon name="plus" />
            </span>
            <span className="title">Add people</span>
          </button>
          {conv.members.map((u) => {
            const m = memberById(u);
            return (
              <Link key={u} to={`/u/${u}`} className="list-item">
                <Avatar member={m} size={42} showMood />
                <div className="grow">
                  <div className="title">
                    {m?.preferredName ?? 'Former member'}
                    {u === me.uid ? ' (you)' : ''}
                  </div>
                  <div className="sub">@{m?.nickname ?? ''}</div>
                </div>
                {conv.admins.includes(u) && <span className="tag" style={{ background: 'var(--sand)', color: 'var(--ink-soft)' }}>Admin</span>}
              </Link>
            );
          })}
        </div>

        <button className="btn btn-danger btn-block" onClick={leave}>
          Leave group
        </button>
      </div>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add people">
        <div className="stack">
          <div className="list" style={{ background: 'var(--sand-2)' }}>
            {candidates.length === 0 && <div className="empty">Everyone is already in this group.</div>}
            {candidates.map((m) => {
              const on = picked.includes(m.uid);
              return (
                <button key={m.uid} className="list-item" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== m.uid) : [...picked, m.uid])}>
                  <Avatar member={m} size={40} />
                  <span className="grow title">{m.preferredName}</span>
                  <span className="icon-btn" style={{ width: 28, height: 28, background: on ? 'var(--teal)' : 'transparent', border: on ? 0 : '2px solid var(--line-2)', color: '#fff' }}>
                    {on && <Icon name="check" size={16} stroke={3} />}
                  </span>
                </button>
              );
            })}
          </div>
          <button className="btn btn-primary btn-lg btn-block" onClick={add} disabled={busy || picked.length === 0}>
            {busy ? 'Adding' : `Add ${picked.length || ''}`.trim()}
          </button>
        </div>
      </Sheet>
    </main>
  );
}
