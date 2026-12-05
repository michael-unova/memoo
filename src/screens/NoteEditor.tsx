import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { useAsk } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { Bubbles } from '../components/Loader';
import { NewReminderSheet, TaskSheet } from '../components/SpaceBits';
import { Empty, Lightbox, Sheet, Spinner } from '../components/ui';
import {
  DEFAULT_SPACE,
  canEdit,
  createNote,
  deleteNote,
  leaveNote,
  newNoteId,
  saveNote,
  shareNote,
  togglePin,
  uploadNotePhoto,
  watchNote,
  watchSpaceSettings,
  type CheckItem,
  type Note,
  type NoteContent,
  type ShareRole,
  type SpaceSettings,
} from '../data/space';
import { errorText } from '../data/util';
import { randomId } from '../lib/ids';
import { NOTE_COLORS } from '../lib/space';
import type { ImageRef } from '../data/types';

const EMPTY: NoteContent = { title: '', text: '', checklist: [], color: '#FFFDF9', photos: [] };
const same = (a: NoteContent, b: NoteContent) => JSON.stringify(a) === JSON.stringify(b);

export function NoteEditor() {
  const { id: param = 'new' } = useParams();
  const me = useMe();
  const { memberById, toast } = useApp();
  const nav = useNavigate();
  const ask = useAsk();
  const [id] = useState(() => (param === 'new' ? newNoteId() : param));
  const [created, setCreated] = useState(param !== 'new');
  const [note, setNote] = useState<Note | null | undefined>(param === 'new' ? null : undefined);
  const [c, setC] = useState<NoteContent>(EMPTY);
  const [status, setStatus] = useState<'saved' | 'saving' | 'idle' | 'error'>('idle');
  const [sharing, setSharing] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [tasking, setTasking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [settings, setSettings] = useState<SpaceSettings>(DEFAULT_SPACE);
  const [newItem, setNewItem] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const lastSaved = useRef<NoteContent>(EMPTY);
  const dirty = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const itemRef = useRef<HTMLInputElement>(null);

  useEffect(() => watchSpaceSettings(me.uid, setSettings), [me.uid]);

  useEffect(() => {
    if (!created) return;
    return watchNote(
      id,
      (n) => {
        setNote(n);
        if (!n) return;
        const remote: NoteContent = { title: n.title, text: n.text, checklist: n.checklist, color: n.color, photos: n.photos };
        if (!dirty.current) {
          setC(remote);
          lastSaved.current = remote;
        }
      },
      () => setNote(null),
    );
  }, [id, created]);

  useEffect(() => {
    if (param === 'new' && created) nav(`/space/note/${id}`, { replace: true });
  }, [param, created, id, nav]);

  const editable = !note || canEdit(note, me.uid);
  const owner = !note || note.ownerId === me.uid;

  const flush = useCallback(
    async (content: NoteContent) => {
      if (same(content, lastSaved.current)) {
        dirty.current = false;
        return;
      }
      const empty = !content.title.trim() && !content.text.trim() && content.checklist.length === 0 && content.photos.length === 0;
      if (!created && empty) return;
      setStatus('saving');
      try {
        if (!created) {
          await createNote(id, me.uid, content);
          setCreated(true);
        } else await saveNote(id, me.uid, content);
        lastSaved.current = content;
        dirty.current = false;
        setStatus('saved');
      } catch (e) {
        setStatus('error');
        toast(errorText(e));
      }
    },
    [created, id, me.uid, toast],
  );

  // Autosave a moment after typing stops, and when leaving the screen.
  useEffect(() => {
    if (!editable || !dirty.current) return;
    const t = window.setTimeout(() => void flush(c), 700);
    return () => window.clearTimeout(t);
  }, [c, editable, flush]);
  const latest = useRef(c);
  latest.current = c;
  useEffect(() => () => void (dirty.current && flush(latest.current)), [flush]);

  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(120, el.scrollHeight)}px`;
  }, [c.text]);

  const edit = (patch: Partial<NoteContent>) => {
    if (!editable) return;
    dirty.current = true;
    setC((x) => ({ ...x, ...patch }));
  };

  if (note === undefined) return <Spinner text="Opening the note" />;
  if (created && note === null)
    return (
      <main className="screen no-nav">
        <header className="topbar">
          <button className="icon-btn plain" aria-label="Back" onClick={() => nav('/space')}>
            <Icon name="back" />
          </button>
          <h1>Note</h1>
        </header>
        <Empty title="This note is no longer available">It was deleted, or it is no longer shared with you.</Empty>
      </main>
    );

  const addItem = () => {
    const t = newItem.trim();
    if (!t) return;
    edit({ checklist: [...c.checklist, { id: randomId(), text: t.slice(0, 200), done: false }] });
    setNewItem('');
    itemRef.current?.focus();
  };
  const setItem = (it: CheckItem, patch: Partial<CheckItem>) => edit({ checklist: c.checklist.map((x) => (x.id === it.id ? { ...x, ...patch } : x)) });

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const added: ImageRef[] = [];
      for (const f of Array.from(files).slice(0, 6 - c.photos.length)) added.push(await uploadNotePhoto(id, me.uid, f));
      const next = { ...latest.current, photos: [...latest.current.photos, ...added].slice(0, 6) };
      dirty.current = true;
      setC(next);
      await flush(next);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setUploading(false);
    }
  };

  const ensureSaved = async (): Promise<boolean> => {
    if (created) return true;
    if (!c.title.trim() && !c.text.trim() && !c.checklist.length) {
      toast('Write something first');
      return false;
    }
    await flush(c);
    return true;
  };

  const others = note ? note.members.filter((u) => u !== note.ownerId) : [];
  const shareLine = note
    ? note.ownerId !== me.uid
      ? `${memberById(note.ownerId)?.preferredName ?? 'Someone'} shared this with you${note.shares[me.uid] === 'view' ? ' · view only' : ''}`
      : others.length
        ? `Shared with ${note.groups.length ? note.groups.map((g) => g.name).join(', ') : others.map((u) => memberById(u)?.preferredName ?? 'someone').slice(0, 3).join(', ')}`
        : ''
    : '';

  return (
    <main className="screen no-nav note-editor" style={{ background: c.color }}>
      <header className="topbar" style={{ background: c.color }}>
        <button className="icon-btn plain" aria-label="Back" onClick={() => nav(-1)}>
          <Icon name="back" />
        </button>
        <span className="grow small" style={{ color: 'var(--teal-dark)', fontWeight: 700 }}>
          {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : status === 'error' ? 'Not saved' : ''}
        </span>
        {note && (
          <button className="icon-btn plain" aria-label={note.pinnedBy.includes(me.uid) ? 'Unpin' : 'Pin to the top'} aria-pressed={note.pinnedBy.includes(me.uid)} onClick={() => togglePin(note, me.uid).catch((e) => toast(errorText(e)))}>
            <Icon name="flag" style={{ color: note.pinnedBy.includes(me.uid) ? 'var(--clay)' : undefined }} />
          </button>
        )}
        <button className="icon-btn plain" aria-label="Remind me about this note" onClick={async () => (await ensureSaved()) && setReminding(true)}>
          <Icon name="bell" />
        </button>
        {owner && (
          <button className="btn btn-primary add-btn" onClick={async () => (await ensureSaved()) && setSharing(true)}>
            <Icon name="users" size={17} /> Share
          </button>
        )}
      </header>
      <div className="pad stack note-body">
        {shareLine && <span className="share-line">{shareLine}</span>}
        <input className="note-title-input" placeholder="Title" aria-label="Title" maxLength={120} value={c.title} readOnly={!editable} onChange={(e) => edit({ title: e.target.value })} />
        <textarea ref={textRef} className="note-text-input" placeholder={editable ? 'Write your note…' : ''} aria-label="Note" value={c.text} readOnly={!editable} onChange={(e) => edit({ text: e.target.value })} />
        {c.checklist.length > 0 && (
          <div className="checklist">
            {c.checklist.map((it) => (
              <div key={it.id} className={`check-item${it.done ? ' done' : ''}`}>
                <button className={`task-check${it.done ? ' on' : ''}`} disabled={!editable} onClick={() => setItem(it, { done: !it.done })} aria-label={it.done ? 'Untick' : 'Tick'}>
                  {it.done && <Icon name="check" size={14} stroke={3} />}
                </button>
                <input className="grow" value={it.text} readOnly={!editable} aria-label="Checklist item" onChange={(e) => setItem(it, { text: e.target.value.slice(0, 200) })} />
                {editable && (
                  <button className="icon-btn plain sm" aria-label="Remove item" onClick={() => edit({ checklist: c.checklist.filter((x) => x.id !== it.id) })}>
                    <Icon name="close" size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {editable && (c.checklist.length > 0 || listOpen) && (
          <div className="check-item add">
            <Icon name="plus" size={18} />
            <input ref={itemRef} className="grow" placeholder="Add an item" aria-label="Add an item" value={newItem} onChange={(e) => setNewItem(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addItem()} onBlur={addItem} />
          </div>
        )}
        {c.photos.length > 0 && (
          <div className="note-photos">
            {c.photos.map((p) => (
              <span key={p.path} className="note-photo-wrap">
                <img src={p.url} alt="" onClick={() => setViewing(p.url)} />
                {editable && (
                  <button className="icon-btn" aria-label="Remove photo" onClick={() => edit({ photos: c.photos.filter((x) => x.path !== p.path) })}>
                    <Icon name="close" size={14} />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
        {editable && (
          <div className="swatches" role="radiogroup" aria-label="Colour">
            {NOTE_COLORS.map((x) => (
              <button key={x} role="radio" aria-checked={c.color === x} className={`swatch${c.color === x ? ' on' : ''}`} style={{ background: x }} aria-label={`Colour ${x}`} onClick={() => edit({ color: x })} />
            ))}
          </div>
        )}
      </div>
      <nav className="note-tools" aria-label="Note tools">
        {editable && (
          <button
            onClick={() => {
              setListOpen(true);
              window.setTimeout(() => itemRef.current?.focus(), 30);
            }}
          >
            <Icon name="check" size={20} />
            Checklist
          </button>
        )}
        {editable && (
          <button disabled={uploading || c.photos.length >= 6} onClick={async () => (await ensureSaved()) && fileRef.current?.click()}>
            {uploading ? <Bubbles size={24} /> : <Icon name="camera" size={20} />}
            Photo
          </button>
        )}
        <button onClick={async () => (await ensureSaved()) && setTasking(true)}>
          <Icon name="calendar" size={20} />
          Make a task
        </button>
        {owner ? (
          <button
            className="danger"
            onClick={async () => {
              if (!created) return nav(-1);
              if (!(await ask('Delete this note?', 'Delete', others.length ? 'It also disappears for the people you shared it with.' : undefined))) return;
              dirty.current = false;
              await deleteNote(id).catch((e) => toast(errorText(e)));
              nav('/space');
            }}
          >
            <Icon name="trash" size={20} />
            Delete
          </button>
        ) : (
          note && (
            <button
              className="danger"
              onClick={async () => {
                if (!(await ask('Remove this note from my notes?', 'Remove', 'The owner keeps it.'))) return;
                await leaveNote(note, me.uid).catch((e) => toast(errorText(e)));
                nav('/space');
              }}
            >
              <Icon name="logout" size={20} />
              Remove
            </button>
          )
        )}
      </nav>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => (addPhotos(e.target.files), (e.target.value = ''))} />
      {note && <ShareSheet open={sharing} note={note} onClose={() => setSharing(false)} />}
      <NewReminderSheet open={reminding} onClose={() => setReminding(false)} defaultText={c.title || c.text.slice(0, 60) || 'Note'} link={`/space/note/${id}`} refId={`note_${id}`} kind="note" />
      <TaskSheet open={tasking} task={null} settings={settings} defaultTitle={c.title || c.text.split('\n')[0]?.slice(0, 100) || ''} noteId={id} onClose={() => setTasking(false)} />
      <Lightbox src={viewing} onClose={() => setViewing(null)} />
    </main>
  );
}

function ShareSheet({ open, note, onClose }: { open: boolean; note: Note; onClose: () => void }) {
  const me = useMe();
  const { members, conversations, memberById, toast } = useApp();
  const [shares, setShares] = useState<Record<string, ShareRole>>({});
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setShares(note.shares);
    setGroups(note.groups);
    setQ('');
  }, [open, note]);
  const t = q.trim().toLowerCase();
  const groupList = conversations.filter((c) => c.type === 'group' && (!t || c.name.toLowerCase().includes(t))).slice(0, 6);
  const people = members.filter((m) => m.uid !== me.uid && !(m.uid in shares) && (!t || m.preferredName.toLowerCase().includes(t))).slice(0, t ? 20 : 6);
  const shared = Object.keys(shares);

  const save = async () => {
    setBusy(true);
    try {
      await shareNote(note, shares, groups.filter((g) => conversations.find((c) => c.id === g.id)?.members.some((u) => u in shares)));
      toast(shared.length ? 'Sharing saved. They get a notification.' : 'The note is private again');
      onClose();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const RoleChip = ({ uid }: { uid: string }) => (
    <button className={`chip role${shares[uid] === 'edit' ? ' edit' : ''}`} onClick={() => setShares({ ...shares, [uid]: shares[uid] === 'edit' ? 'view' : 'edit' })} aria-label={`${memberById(uid)?.preferredName}: ${shares[uid] === 'edit' ? 'can edit' : 'can view'}. Tap to change.`}>
      {shares[uid] === 'edit' ? 'Can edit' : 'Can view'}
    </button>
  );

  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title="Share this note">
      <div className="stack" style={{ gap: 12 }}>
        <span className="small muted" style={{ marginTop: -6 }}>
          {note.title || 'Untitled note'}
        </span>
        <label className="search-box" style={{ background: 'var(--sand)' }}>
          <Icon name="search" size={18} />
          <input placeholder="Search a colleague or a group" aria-label="Search a colleague or a group" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {shared.length > 0 && (
          <div className="stack" style={{ gap: 8 }}>
            {shared.map((u) => (
              <div key={u} className="row">
                <Avatar member={memberById(u)} size={38} />
                <span className="grow ellipsis" style={{ fontWeight: 700 }}>
                  {memberById(u)?.preferredName ?? 'Someone'}
                </span>
                <RoleChip uid={u} />
                <button
                  className="icon-btn soft sm"
                  aria-label="Stop sharing with this person"
                  onClick={() => {
                    const next = { ...shares };
                    delete next[u];
                    setShares(next);
                  }}
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
        {(groupList.length > 0 || people.length > 0) && <span className="field-label">ADD</span>}
        <div className="list" style={{ background: 'var(--sand-2)' }}>
          {groupList.map((g) => (
            <button
              key={g.id}
              className="list-item"
              style={{ minHeight: 56 }}
              onClick={() => {
                const next = { ...shares };
                g.members.filter((u) => u !== me.uid && u !== note.ownerId).forEach((u) => (next[u] = next[u] ?? 'edit'));
                setShares(next);
                if (!groups.some((x) => x.id === g.id)) setGroups([...groups, { id: g.id, name: g.name }]);
              }}
            >
              <span className="icon-btn" style={{ background: 'var(--ink)', color: '#F0743E', width: 38, height: 38 }}>
                <Icon name="users" size={18} />
              </span>
              <span className="grow">
                <span className="title" style={{ display: 'block' }}>
                  {g.name}
                </span>
                <span className="sub">Group · {g.members.length} people</span>
              </span>
              <Icon name="plus" size={18} />
            </button>
          ))}
          {people.map((m) => (
            <button key={m.uid} className="list-item" style={{ minHeight: 56 }} onClick={() => setShares({ ...shares, [m.uid]: 'edit' })}>
              <Avatar member={m} size={38} />
              <span className="grow title">{m.preferredName}</span>
              <Icon name="plus" size={18} />
            </button>
          ))}
        </div>
        <span className="small muted">They get a notification and find it in their notes. Tap "Can edit" to switch to "Can view". You can stop sharing at any time.</span>
        <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={save}>
          {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : 'Save sharing'}
        </button>
      </div>
    </Sheet>
  );
}
