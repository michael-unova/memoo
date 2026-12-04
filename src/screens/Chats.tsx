import { useRef, useState } from 'react';
import { PHOTO_ACCEPT, snapshotFiles } from '../lib/media';
import { Link, useNavigate } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon, Ticks } from '../components/Icon';
import { Empty, Sheet } from '../components/ui';
import { clearConversations, createGroup, openDirect, unreadCount, visibleFor } from '../data/chat';
import { directStatus, seenByMembers } from '../lib/status';
import { useAsk } from '../components/Dialog';
import { errorText } from '../data/util';
import { dmPeer } from '../lib/ids';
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
  const { conversations, memberById, toast } = useApp();
  const chatTitle = useChatTitle();
  const ask = useAsk();
  const [picker, setPicker] = useState<'none' | 'direct' | 'group'>('none');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const hold = useRef<number | null>(null);
  const held = useRef(false);

  const selecting = selected !== null;
  const toggle = (id: string) => {
    const next = new Set(selected ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next.size ? next : null);
  };
  const startHold = (id: string) => {
    held.current = false;
    if (hold.current) window.clearTimeout(hold.current);
    hold.current = window.setTimeout(() => {
      held.current = true;
      navigator.vibrate?.(15);
      toggle(id);
    }, 450);
  };
  const endHold = () => {
    if (hold.current) window.clearTimeout(hold.current);
    hold.current = null;
  };
  const removeSelected = async () => {
    if (!selected?.size) return;
    const n = selected.size;
    if (!(await ask(`Delete ${n} chat${n > 1 ? 's' : ''}?`, 'Delete', 'They leave your inbox and their messages are hidden for you. The others keep theirs. A new message brings the chat back.'))) return;
    try {
      await clearConversations([...selected], me.uid);
      toast(n > 1 ? `${n} chats deleted` : 'Chat deleted');
      setSelected(null);
    } catch (e) {
      toast(errorText(e));
    }
  };

  const filtered = conversations.filter((c) => {
    if (!visibleFor(c, me.uid)) return false;
    if (!q.trim()) return true;
    return chatTitle(c).title.toLowerCase().includes(q.trim().toLowerCase());
  });

  return (
    <main className="screen">
      {selecting ? (
        <header className="topbar">
          <button className="icon-btn plain" aria-label="Cancel selection" onClick={() => setSelected(null)}>
            <Icon name="close" size={22} />
          </button>
          <h1 className="grow">{selected!.size} selected</h1>
          <button className="btn btn-ghost" style={{ height: 40, fontSize: 13 }} onClick={() => setSelected(new Set(filtered.map((c) => c.id)))}>
            All
          </button>
          <button className="icon-btn" style={{ background: '#FEE2E2', color: '#B91C1C' }} aria-label="Delete selected chats" onClick={removeSelected}>
            <Icon name="trash" size={20} />
          </button>
        </header>
      ) : (
        <header className="topbar">
          <h1>Chats</h1>
          <button className="icon-btn" aria-label="New group" onClick={() => setPicker('group')}>
            <Icon name="users" size={20} />
          </button>
          <button className="icon-btn" style={{ background: 'var(--teal)', color: '#fff' }} aria-label="New message" onClick={() => setPicker('direct')}>
            <Icon name="edit" size={20} />
          </button>
        </header>
      )}

      <div className="pad stack">
        <label className="sr-only" htmlFor="chat-search">
          Search chats
        </label>
        <input id="chat-search" className="input" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} />

        {!selecting && filtered.length > 1 && <span className="small muted">Press and hold a chat to select and delete.</span>}
        {filtered.length === 0 && !q.trim() ? (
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
              const count = unreadCount(c, me.uid);
              const unread = count > 0;
              const last = c.lastMessage;
              // Status of my last message, like in the chat: sent, delivered or seen.
              let status: { label: string; seen: boolean; double: boolean } | null = null;
              if (last && last.senderId === me.uid && last.kind !== 'system' && last.text !== 'Message deleted') {
                if (c.type === 'dm') {
                  const peer = dmPeer(c.id, me.uid);
                  const s = directStatus(last.at, false, peer ? c.delivered[peer] : null, peer ? c.reads[peer] : null);
                  status = { label: s === 'seen' ? 'Seen' : s === 'delivered' ? 'Delivered' : 'Sent', seen: s === 'seen', double: s !== 'sent' };
                } else {
                  const n = seenByMembers(last.at, me.uid, c.reads).length;
                  status = { label: n ? `Seen by ${n}` : 'Sent', seen: n > 0, double: n > 0 };
                }
              }
              const who = last && c.type === 'group' && last.kind !== 'system' ? `${last.senderId === me.uid ? 'You' : memberById(last.senderId)?.preferredName ?? ''}: ` : last?.senderId === me.uid && last.kind !== 'system' ? 'You: ' : '';
              const sysWho = last?.kind === 'system' ? `${last.senderId === me.uid ? 'You' : memberById(last.senderId)?.preferredName ?? 'Someone'} ` : '';
              return (
                <Link
                  key={c.id}
                  to={`/chats/${c.id}`}
                  className={`list-item chat-row${unread ? ' unread' : ''}`}
                  style={selected?.has(c.id) ? { background: 'var(--teal-soft)' } : undefined}
                  aria-selected={selecting ? selected!.has(c.id) : undefined}
                  onPointerDown={() => startHold(c.id)}
                  onPointerUp={endHold}
                  onPointerLeave={endHold}
                  onPointerCancel={endHold}
                  onContextMenu={(e) => {
                    // Android also fires this after a long press: the hold already selected the chat,
                    // so only act when the hold did not (a right-click on a computer).
                    e.preventDefault();
                    endHold();
                    if (held.current) return;
                    held.current = true;
                    toggle(c.id);
                  }}
                  onClick={(e) => {
                    if (held.current) {
                      e.preventDefault();
                      held.current = false;
                      return;
                    }
                    if (selecting) {
                      e.preventDefault();
                      toggle(c.id);
                    }
                  }}
                >
                  {selecting && (
                    <span className={`chat-row-select${selected!.has(c.id) ? ' on' : ''}`} aria-hidden="true">
                      {selected!.has(c.id) && <Icon name="check" size={14} stroke={3} />}
                    </span>
                  )}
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
                      {status && (
                        <span className={`last-status${status.seen ? ' seen' : ''}`} title={status.label} aria-label={status.label}>
                          <Ticks double={status.double} />
                        </span>
                      )}
                      <span className="sub grow ellipsis">{last ? `${who}${sysWho}${last.text}` : 'Say hello'}</span>
                      {status && <span className={`last-status${status.seen ? ' seen' : ''}`}>{status.label}</span>}
                      {unread && (
                        <span className="unread-count" aria-label={`${count} new message${count > 1 ? 's' : ''}`}>
                          {count > 99 ? '99+' : count}
                        </span>
                      )}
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
