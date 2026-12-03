import { useState } from 'react';
import { PHOTO_ACCEPT, snapshotFiles } from '../lib/media';
import { Link, useNavigate } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Empty, Sheet } from '../components/ui';
import { createGroup, openDirect } from '../data/chat';
import { errorText } from '../data/util';
import { dmPeer } from '../lib/ids';
import { isUnread } from '../lib/status';
import { shortTime } from '../lib/time';
import type { Conversation } from '../data/types';

export function useChatTitle() {
  const { memberById } = useApp();
  const me = useMe();
  return (c: Conversation) => {
    if (c.type === 'group') return { title: c.name || 'Group', member: undefined, photoURL: c.photoURL };
    const peer = dmPeer(c.id, me.uid);
    const m = peer ? memberById(peer) : undefined;
    return { title: m?.preferredName ?? 'Former member', member: m, photoURL: m?.photoURL ?? null };
  };
}

export function Chats() {
  const me = useMe();
  const { conversations, memberById } = useApp();
  const chatTitle = useChatTitle();
  const [picker, setPicker] = useState<'none' | 'direct' | 'group'>('none');
  const [q, setQ] = useState('');

  const filtered = conversations.filter((c) => {
    if (!q.trim()) return true;
    return chatTitle(c).title.toLowerCase().includes(q.trim().toLowerCase());
  });

  return (
    <main className="screen">
      <header className="topbar">
        <h1>Chats</h1>
        <button className="icon-btn" aria-label="New group" onClick={() => setPicker('group')}>
          <Icon name="users" size={20} />
        </button>
        <button className="icon-btn" style={{ background: 'var(--teal)', color: '#fff' }} aria-label="New message" onClick={() => setPicker('direct')}>
          <Icon name="edit" size={20} />
        </button>
      </header>

      <div className="pad stack">
        <label className="sr-only" htmlFor="chat-search">
          Search chats
        </label>
        <input id="chat-search" className="input" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} />

        {conversations.length === 0 ? (
          <Empty title="No chats yet">
            <span>Send a message to a colleague or start a group.</span>
            <button className="btn btn-primary" onClick={() => setPicker('direct')}>
              New message
            </button>
          </Empty>
        ) : (
          <div className="list">
            {filtered.map((c) => {
              const t = chatTitle(c);
              const unread = isUnread(c.lastMessage?.at, c.lastMessage?.senderId, c.reads[me.uid], me.uid);
              const last = c.lastMessage;
              const who = last && c.type === 'group' && last.kind !== 'system' ? `${last.senderId === me.uid ? 'You' : memberById(last.senderId)?.preferredName ?? ''}: ` : last?.senderId === me.uid && last.kind !== 'system' ? 'You: ' : '';
              const sysWho = last?.kind === 'system' ? `${last.senderId === me.uid ? 'You' : memberById(last.senderId)?.preferredName ?? 'Someone'} ` : '';
              return (
                <Link key={c.id} to={`/chats/${c.id}`} className={`list-item${unread ? ' unread' : ''}`}>
                  {c.type === 'group' ? (
                    t.photoURL ? (
                      <Avatar name={t.title} photoURL={t.photoURL} size={50} />
                    ) : (
                      <span className="avatar" style={{ width: 50, height: 50, borderRadius: 16, background: 'var(--teal)', color: '#fff' }}>
                        <Icon name="users" size={24} />
                      </span>
                    )
                  ) : (
                    <Avatar member={t.member} size={50} showMood />
                  )}
                  <div className="grow">
                    <div className="row" style={{ gap: 6 }}>
                      <span className="title grow ellipsis">{t.title}</span>
                      <span className="small muted">{shortTime(last?.at ?? c.updatedAt)}</span>
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      <span className="sub grow ellipsis">{last ? `${who}${sysWho}${last.text}` : 'Say hello'}</span>
                      {unread && <span className="badge-dot" aria-label="Unread" />}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      <PeoplePicker mode={picker} onClose={() => setPicker('none')} />
    </main>
  );
}

function PeoplePicker({ mode, onClose }: { mode: 'none' | 'direct' | 'group'; onClose: () => void }) {
  const me = useMe();
  const { members, toast } = useApp();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const people = members.filter(
    (m) =>
      m.uid !== me.uid &&
      (!q.trim() || m.preferredName.toLowerCase().includes(q.toLowerCase()) || m.handleLower.includes(q.toLowerCase().replace(/^@/, ''))),
  );

  const close = () => {
    setQ('');
    setPicked([]);
    setName('');
    setPhoto(null);
    setBusy(false);
    onClose();
  };

  const openWith = async (uid: string) => {
    setBusy(true);
    try {
      const id = await openDirect(me.uid, uid);
      close();
      nav(`/chats/${id}`);
    } catch (e) {
      toast(errorText(e));
      setBusy(false);
    }
  };

  const makeGroup = async () => {
    if (!name.trim()) return toast('Give the group a name');
    if (picked.length === 0) return toast('Pick at least one person');
    setBusy(true);
    try {
      const id = await createGroup(me.uid, name, picked, photo);
      close();
      nav(`/chats/${id}`);
    } catch (e) {
      toast(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Sheet open={mode !== 'none'} onClose={close} title={mode === 'group' ? 'New group' : 'New message'}>
      <div className="stack">
        {mode === 'group' && (
          <>
            <div className="field">
              <label htmlFor="group-name">Group name</label>
              <input id="group-name" className="input" maxLength={60} placeholder="Saturday Football" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="group-photo">Group photo (optional)</label>
              <input id="group-photo" type="file" accept={PHOTO_ACCEPT} onChange={async (e) => setPhoto((await snapshotFiles(e.target.files))[0] ?? null)} />
            </div>
          </>
        )}
        <label className="sr-only" htmlFor="people-search">
          Search people
        </label>
        <input id="people-search" className="input" placeholder="Search by name or @nickname" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="list" style={{ background: 'var(--sand-2)' }}>
          {people.length === 0 && <div className="empty">Nobody found.</div>}
          {people.map((m) => {
            const on = picked.includes(m.uid);
            return (
              <button
                key={m.uid}
                className="list-item"
                disabled={busy}
                aria-pressed={mode === 'group' ? on : undefined}
                onClick={() => (mode === 'group' ? setPicked(on ? picked.filter((x) => x !== m.uid) : [...picked, m.uid]) : openWith(m.uid))}
              >
                <Avatar member={m} size={42} showMood />
                <div className="grow">
                  <div className="title">{m.preferredName}</div>
                  <div className="sub">@{m.nickname}</div>
                </div>
                {mode === 'group' && (
                  <span
                    className="icon-btn"
                    style={{ width: 28, height: 28, background: on ? 'var(--teal)' : 'transparent', border: on ? 0 : '2px solid var(--line-2)', color: '#fff' }}
                  >
                    {on && <Icon name="check" size={16} stroke={3} />}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {mode === 'group' && (
          <button className="btn btn-primary btn-lg btn-block" onClick={makeGroup} disabled={busy}>
            {busy ? 'Creating' : `Create group${picked.length ? ` with ${picked.length + 1}` : ''}`}
          </button>
        )}
      </div>
    </Sheet>
  );
}

export { PeoplePicker };
