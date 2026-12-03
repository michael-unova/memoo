import { useEffect, useState } from 'react';
import { DateField } from '../components/Pickers';
import { useAsk } from '../components/Dialog';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Bubbles, ListSkeleton } from '../components/Loader';
import { BackButton, Empty, Sheet, Spinner } from '../components/ui';
import {
  IDEA_FIELDS,
  IDEA_FIELD_ORDER,
  IDEA_STATUS,
  addIdeaComment,
  createIdea,
  deleteIdea,
  deleteIdeaComment,
  setIdeaStatus,
  vote,
  watchIdea,
  watchIdeaComments,
  watchIdeas,
  watchMyVote,
} from '../data/ideas';
import { errorText } from '../data/util';
import { friendlyDate, isoDate, parseIsoDate, shortTime } from '../lib/time';
import type { Comment, Idea, IdeaField, IdeaStatus } from '../data/types';

function daysLeft(closesOn: string | null): number | null {
  if (!closesOn) return null;
  const end = parseIsoDate(closesOn).getTime() + 24 * 3600 * 1000;
  return Math.ceil((end - Date.now()) / (24 * 3600 * 1000));
}

function Voter({ idea }: { idea: Idea }) {
  const me = useMe();
  const { toast } = useApp();
  const [mine, setMine] = useState<1 | -1 | 0>(0);
  useEffect(() => watchMyVote(idea.id, me.uid, setMine), [idea.id, me.uid]);
  const left = daysLeft(idea.closesOn);
  const closed = idea.status !== 'open' || (left != null && left <= 0);

  const cast = async (v: 1 | -1) => {
    if (closed) return toast('Voting is closed for this idea');
    const next = mine === v ? 0 : v;
    const prev = mine;
    setMine(next);
    try {
      await vote(idea.id, me.uid, next);
    } catch (e) {
      setMine(prev);
      toast(errorText(e));
    }
  };

  return (
    <div className="stack" style={{ alignItems: 'center', gap: 2, width: 52, flexShrink: 0 }}>
      <button
        className="icon-btn"
        style={{ width: 46, height: 40, borderRadius: 12, background: mine === 1 ? 'var(--teal)' : 'transparent', color: mine === 1 ? '#fff' : 'var(--teal)', border: mine === 1 ? 0 : '1px solid var(--line-2)' }}
        aria-label="Vote up"
        aria-pressed={mine === 1}
        onClick={(e) => (e.preventDefault(), cast(1))}
      >
        <Icon name="up" stroke={2.6} />
      </button>
      <span style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 20 }}>{idea.score}</span>
      <button
        className="icon-btn"
        style={{ width: 46, height: 32, borderRadius: 12, background: mine === -1 ? '#FDE2E2' : 'transparent', color: mine === -1 ? '#A11D1D' : 'var(--faint)' }}
        aria-label="Vote down"
        aria-pressed={mine === -1}
        onClick={(e) => (e.preventDefault(), cast(-1))}
      >
        <Icon name="down" stroke={2.6} />
      </button>
    </div>
  );
}

function StatusTag({ idea }: { idea: Idea }) {
  const s = IDEA_STATUS[idea.status];
  const left = daysLeft(idea.closesOn);
  const label = idea.status === 'open' && left != null ? (left > 0 ? `Open · ${left} day${left === 1 ? '' : 's'} left` : 'Voting closed') : s.label;
  return (
    <span className="tag" style={{ background: s.bg, color: s.fg, alignSelf: 'flex-start' }}>
      {label}
    </span>
  );
}

export function Ideas() {
  const me = useMe();
  const { memberById, toast } = useApp();
  const nav = useNavigate();
  const [field, setField] = useState<IdeaField | null>(null);
  const [sort, setSort] = useState<'top' | 'new'>('top');
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [newField, setNewField] = useState<IdeaField>('events');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [closes, setCloses] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setIdeas(null);
    return watchIdeas(field, sort, setIdeas, () => setIdeas([]));
  }, [field, sort]);

  const submit = async () => {
    if (title.trim().length < 4) return toast('Describe your idea in a few words');
    setBusy(true);
    try {
      const id = await createIdea(me.uid, newField, title, details, closes || null);
      setCreating(false);
      setTitle('');
      setDetails('');
      setCloses('');
      nav(`/ideas/${id}`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="screen">
      <header className="topbar">
        <BackButton to="/" />
        <div className="grow">
          <h1 style={{ flex: 'none' }}>Ideas</h1>
          <div className="small muted">Suggest it, the team votes it up</div>
        </div>
        <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr', width: 128 }}>
          <button className={sort === 'top' ? 'on' : ''} onClick={() => setSort('top')}>
            Top
          </button>
          <button className={sort === 'new' ? 'on' : ''} onClick={() => setSort('new')}>
            New
          </button>
        </div>
      </header>
      <div className="chips">
        <button className={`chip${field === null ? ' active' : ''}`} onClick={() => setField(null)}>
          All
        </button>
        {IDEA_FIELD_ORDER.map((f) => {
          const s = IDEA_FIELDS[f];
          const on = field === f;
          return (
            <button key={f} className="chip" style={on ? { background: s.fg, color: '#fff' } : { background: s.bg, color: s.fg }} onClick={() => setField(f)}>
              {s.label}
            </button>
          );
        })}
      </div>
      <div className="pad stack">
        {ideas === null && <ListSkeleton rows={4} />}
        {ideas?.length === 0 && <Empty title="No ideas here yet">Be the first to suggest something.</Empty>}
        {ideas?.map((idea) => (
          <Link key={idea.id} to={`/ideas/${idea.id}`} className="card row" style={{ alignItems: 'flex-start', gap: 12, textDecoration: 'none', color: 'inherit' }}>
            <Voter idea={idea} />
            <div className="stack grow" style={{ gap: 6 }}>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <StatusTag idea={idea} />
                <span className="tag" style={{ background: IDEA_FIELDS[idea.field].bg, color: IDEA_FIELDS[idea.field].fg }}>
                  {IDEA_FIELDS[idea.field].label}
                </span>
              </div>
              <span style={{ fontWeight: 600, fontSize: 15, lineHeight: 1.35 }}>{idea.title}</span>
              <span className="small muted">
                @{memberById(idea.authorId)?.nickname ?? 'former'} · {idea.commentCount} comment{idea.commentCount === 1 ? '' : 's'} · {idea.up} up, {idea.down} down
              </span>
            </div>
          </Link>
        ))}
      </div>

      <button className="fab" aria-label="Suggest an idea" onClick={() => setCreating(true)} style={{ background: 'var(--ink)' }}>
        <Icon name="bulb" size={26} />
      </button>

      <Sheet open={creating} onClose={() => !busy && setCreating(false)} title="Suggest an idea">
        <div className="stack">
          <div className="segmented" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            {IDEA_FIELD_ORDER.map((f) => (
              <button key={f} className={newField === f ? 'on' : ''} onClick={() => setNewField(f)}>
                {IDEA_FIELDS[f].label}
              </button>
            ))}
          </div>
          <div className="field">
            <label htmlFor="idea-title">Your idea</label>
            <input id="idea-title" className="input" maxLength={120} placeholder="Secret Santa for Christmas, 10,000 Ar max" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="idea-details">More details (optional)</label>
            <textarea id="idea-details" className="textarea" maxLength={2000} rows={3} value={details} onChange={(e) => setDetails(e.target.value)} />
          </div>
          <DateField id="idea-close" label="Voting closes on (optional)" placeholder="No closing date" optional min={isoDate(new Date())} value={closes || null} onChange={(v) => setCloses(v ?? '')} />
          <button className="btn btn-primary btn-lg btn-block" onClick={submit} disabled={busy}>
            {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : 'Share idea'}
          </button>
        </div>
      </Sheet>
    </main>
  );
}

export function IdeaDetail() {
  const { id = '' } = useParams();
  const me = useMe();
  const { memberById, toast } = useApp();
  const nav = useNavigate();
  const [idea, setIdea] = useState<Idea | null | undefined>(undefined);
  const ask = useAsk();
  const [comments, setComments] = useState<Comment[]>([]);
  const [text, setText] = useState('');

  useEffect(() => watchIdea(id, setIdea, () => setIdea(null)), [id]);
  useEffect(() => watchIdeaComments(id, setComments), [id]);

  if (idea === undefined) return <Spinner />;
  if (idea === null) {
    return (
      <main className="screen">
        <header className="topbar">
          <BackButton to="/ideas" />
          <h1>Idea</h1>
        </header>
        <Empty title="This idea was removed" />
      </main>
    );
  }

  const author = memberById(idea.authorId);
  const canManage = idea.authorId === me.uid || me.role === 'lead' || me.role === 'admin';
  const total = idea.up + idea.down;

  const send = async () => {
    if (!text.trim()) return;
    try {
      await addIdeaComment(idea.id, me.uid, text);
      setText('');
    } catch (e) {
      toast(errorText(e));
    }
  };

  return (
    <main className="screen">
      <header className="topbar">
        <BackButton to="/ideas" />
        <h1>Idea</h1>
        {(idea.authorId === me.uid || me.role === 'admin') && (
          <button
            className="icon-btn"
            aria-label="Delete idea"
            onClick={async () => {
              if (!(await ask('Delete this idea?', 'Delete', 'Its votes and comments are removed too.'))) return;
              try {
                await deleteIdea(idea.id);
                nav('/ideas', { replace: true });
              } catch (e) {
                toast(errorText(e));
              }
            }}
          >
            <Icon name="trash" size={20} />
          </button>
        )}
      </header>
      <div className="pad stack">
        <div className="card row" style={{ alignItems: 'flex-start', gap: 12 }}>
          <Voter idea={idea} />
          <div className="stack grow" style={{ gap: 8 }}>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <StatusTag idea={idea} />
              <span className="tag" style={{ background: IDEA_FIELDS[idea.field].bg, color: IDEA_FIELDS[idea.field].fg }}>
                {IDEA_FIELDS[idea.field].label}
              </span>
            </div>
            <strong style={{ fontSize: 18, lineHeight: 1.3 }}>{idea.title}</strong>
            {idea.details && <p style={{ margin: 0, whiteSpace: 'pre-wrap', color: 'var(--ink-soft)' }}>{idea.details}</p>}
            <Link to={`/u/${idea.authorId}`} className="row small" style={{ textDecoration: 'none', color: 'var(--muted)' }}>
              <Avatar member={author} size={24} /> {author?.preferredName ?? 'Former member'} · {shortTime(idea.createdAt)}
              {idea.closesOn ? ` · closes ${friendlyDate(idea.closesOn)}` : ''}
            </Link>
            <div style={{ height: 8, borderRadius: 4, background: '#FDE2E2', overflow: 'hidden', display: total ? 'block' : 'none' }}>
              <div style={{ height: '100%', width: `${total ? (idea.up / total) * 100 : 0}%`, background: 'var(--teal)' }} />
            </div>
            <span className="small muted">
              {idea.up} up · {idea.down} down
            </span>
          </div>
        </div>

        {canManage && (
          <div className="card stack">
            <span className="label">Status</span>
            <div className="segmented" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
              {(Object.keys(IDEA_STATUS) as IdeaStatus[]).map((st) => (
                <button key={st} className={idea.status === st ? 'on' : ''} onClick={() => setIdeaStatus(idea.id, st).catch((e) => toast(errorText(e)))}>
                  {IDEA_STATUS[st].label}
                </button>
              ))}
            </div>
          </div>
        )}

        <section className="card stack" aria-label="Comments">
          <strong>Comments</strong>
          {comments.length === 0 && <span className="small muted">No comments yet.</span>}
          {comments.map((c) => {
            const a = memberById(c.authorId);
            return (
              <div key={c.id} className="row" style={{ alignItems: 'flex-start' }}>
                <Avatar member={a} size={32} />
                <div className="grow" style={{ background: 'var(--sand-2)', borderRadius: 14, padding: '8px 12px' }}>
                  <div className="small" style={{ fontWeight: 700 }}>
                    {a?.preferredName ?? 'Former member'} <span className="muted" style={{ fontWeight: 400 }}>{shortTime(c.createdAt)}</span>
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.text}</div>
                </div>
                {(c.authorId === me.uid || me.role === 'admin') && (
                  <button className="icon-btn plain" style={{ width: 32, height: 32 }} aria-label="Delete comment" onClick={() => deleteIdeaComment(idea.id, c.id).catch((e) => toast(errorText(e)))}>
                    <Icon name="trash" size={16} />
                  </button>
                )}
              </div>
            );
          })}
          <div className="row">
            <input className="input grow" placeholder="Add a comment" aria-label="Add a comment" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} />
            <button className="icon-btn" style={{ background: 'var(--teal)', color: '#fff' }} aria-label="Send comment" onClick={send} disabled={!text.trim()}>
              <Icon name="send" size={18} />
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
