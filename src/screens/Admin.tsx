import { useEffect, useMemo, useState } from 'react';
import { ChoiceField } from '../components/Pickers';
import { useAsk } from '../components/Dialog';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { BackButton, Empty, Sheet, Toggle } from '../components/ui';
import { getClockConfig, saveClockConfig, type ClockConfig } from '../data/clock';
import { getInviteCode, setInviteCode, watchAllUsers } from '../data/users';
import { adminAction, watchAdminLog, type AdminLogEntry } from '../data/admin';
import { uploadSound } from '../data/sounds';
import { Bubbles } from '../components/Loader';
import { errorText } from '../data/util';
import { TITLES, TITLE_ORDER } from '../lib/catalog';
import { handleError, normalizeHandle } from '../lib/ids';
import { matches } from '../lib/search';
import { shortTime } from '../lib/time';
import type { Member, Role, TitleKey } from '../data/types';

const ACCESS: { value: Role; label: string; hint: string }[] = [
  { value: 'member', label: 'Member', hint: 'Posts, chats, plays. Cannot post Urgent.' },
  { value: 'lead', label: 'Lead', hint: 'Can post Urgent and sees who has not seen a post yet.' },
  { value: 'admin', label: 'Admin', hint: 'Everything, plus this admin page.' },
];

type Tab = 'people' | 'settings' | 'history';
type Filter = 'all' | 'leads' | 'agents' | 'admins' | 'suspended' | 'removed';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Active' },
  { id: 'leads', label: 'Leads and managers' },
  { id: 'agents', label: 'Agents' },
  { id: 'admins', label: 'Admins' },
  { id: 'suspended', label: 'Suspended' },
  { id: 'removed', label: 'Removed' },
];

function TitleTag({ t }: { t: TitleKey }) {
  const x = TITLES[t];
  return (
    <span className="tag" style={{ background: x.bg, color: x.fg }}>
      {x.label}
    </span>
  );
}

function StatusTag({ m }: { m: Member }) {
  if (m.status === 'active') return m.role === 'admin' ? <span className="tag" style={{ background: '#1B1F2A', color: '#fff' }}>Admin</span> : null;
  return (
    <span className="tag" style={m.status === 'suspended' ? { background: '#FDF3C7', color: '#7A5A00' } : { background: '#FEE2E2', color: '#B91C1C' }}>
      {m.status === 'suspended' ? 'Suspended' : 'Removed'}
    </span>
  );
}

export function Admin() {
  const me = useMe();
  const [tab, setTab] = useState<Tab>('people');
  const [people, setPeople] = useState<Member[] | null>(null);

  useEffect(() => (me.role === 'admin' ? watchAllUsers(setPeople, () => setPeople([])) : undefined), [me.role]);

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

  return (
    <main className="screen">
      <header className="topbar">
        <BackButton />
        <h1>Team admin</h1>
      </header>
      <div className="pad" style={{ paddingBottom: 0 }}>
        <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr 1fr' }} role="tablist">
          {(['people', 'settings', 'history'] as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              {t === 'people' ? 'People' : t === 'settings' ? 'Settings' : 'History'}
            </button>
          ))}
        </div>
      </div>
      {tab === 'people' && <People people={people} />}
      {tab === 'settings' && <Settings />}
      {tab === 'history' && <History people={people ?? []} />}
    </main>
  );
}

export function People({ people }: { people: Member[] | null }) {
  const me = useMe();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const list = people ?? [];
    return { active: list.filter((m) => m.status === 'active').length, suspended: list.filter((m) => m.status === 'suspended').length, removed: list.filter((m) => m.status === 'removed').length };
  }, [people]);

  const shown = (people ?? []).filter((m) => {
    if (q.trim() && !matches(`${m.preferredName} ${m.nickname} ${m.team} ${TITLES[m.title].label}`, q)) return false;
    switch (filter) {
      case 'suspended':
        return m.status === 'suspended';
      case 'removed':
        return m.status === 'removed';
      case 'admins':
        return m.status === 'active' && m.role === 'admin';
      case 'leads':
        return m.status === 'active' && TITLES[m.title].access === 'lead';
      case 'agents':
        return m.status === 'active' && m.title === 'agent';
      default:
        return m.status === 'active';
    }
  });
  const open = (people ?? []).find((m) => m.uid === openId) ?? null;

  return (
    <div className="pad stack">
      <div className="row" style={{ gap: 8 }}>
        {[
          { n: counts.active, label: 'Active', bg: 'var(--teal-soft)', fg: 'var(--teal)', f: 'all' as Filter },
          { n: counts.suspended, label: 'Suspended', bg: '#FDF3C7', fg: '#7A5A00', f: 'suspended' as Filter },
          { n: counts.removed, label: 'Removed', bg: '#FEE2E2', fg: '#B91C1C', f: 'removed' as Filter },
        ].map((x) => (
          <button key={x.label} className="card grow" onClick={() => setFilter(x.f)} style={{ border: 0, textAlign: 'left', padding: 12, background: x.bg, color: x.fg }}>
            <div style={{ fontFamily: 'var(--display)', fontSize: 26, fontWeight: 700, lineHeight: 1 }}>{people ? x.n : '·'}</div>
            <div className="small" style={{ fontWeight: 600, marginTop: 4 }}>
              {x.label}
            </div>
          </button>
        ))}
      </div>

      <div className="row" style={{ height: 46, borderRadius: 23, background: 'var(--paper)', padding: '0 14px', gap: 8 }}>
        <Icon name="search" size={18} style={{ color: 'var(--muted)' }} />
        <input type="search" placeholder="Search name, nickname, job or team" aria-label="Search people" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', fontSize: 15, outline: 'none' }} />
      </div>

      <div className="chips" style={{ padding: 0 }}>
        {FILTERS.map((f) => (
          <button key={f.id} className={`chip${filter === f.id ? ' active' : ''}`} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>

      {people === null && <Bubbles size={40} label="Loading people" />}
      {people && shown.length === 0 && <Empty title="Nobody here">Try another filter or search.</Empty>}
      {shown.length > 0 && (
        <div className="list">
          {shown.map((m) => (
            <button key={m.uid} className="list-item" onClick={() => setOpenId(m.uid)} style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left', opacity: m.status === 'active' ? 1 : 0.75 }}>
              <Avatar member={m} size={42} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="title ellipsis">
                  {m.preferredName}
                  {m.uid === me.uid && <span className="small muted"> (you)</span>}
                </div>
                <div className="sub ellipsis">
                  @{m.nickname}
                  {m.team ? ` · ${m.team}` : ''}
                </div>
                <div className="row" style={{ gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                  <TitleTag t={m.title} />
                  <StatusTag m={m} />
                </div>
              </div>
              <Icon name="chevron" size={18} style={{ color: 'var(--muted)' }} />
            </button>
          ))}
        </div>
      )}
      <MemberSheet member={open} onClose={() => setOpenId(null)} />
    </div>
  );
}

function MemberSheet({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const me = useMe();
  const { toast } = useApp();
  const ask = useAsk();
  const [name, setName] = useState('');
  const [nick, setNick] = useState('');
  const [title, setTitle] = useState<TitleKey>('agent');
  const [team, setTeam] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!member) return;
    setName(member.preferredName);
    setNick(member.nickname);
    setTitle(member.title);
    setTeam(member.team);
    setRole(member.role);
    setReason('');
  }, [member?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!member) return null;
  const self = member.uid === me.uid;
  const nickErr = nick.trim() ? handleError(nick) : 'Choose a nickname';
  const dirty = name.trim() !== member.preferredName || normalizeHandle(nick) !== member.handleLower || nick.trim().replace(/^@/, '') !== member.nickname || title !== member.title || team.trim() !== member.team || role !== member.role;

  const run = async (label: string, fn: () => Promise<void>, done: string) => {
    setBusy(label);
    try {
      await fn();
      toast(done);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const save = () => {
    if (name.trim().length < 2) return toast('The name needs at least 2 characters');
    if (nickErr) return toast(`Nickname: ${nickErr}`);
    void run(
      'save',
      () =>
        adminAction({
          action: 'update',
          uid: member.uid,
          ...(name.trim() !== member.preferredName ? { preferredName: name.trim() } : {}),
          ...(nick.trim().replace(/^@/, '') !== member.nickname ? { nickname: nick.trim().replace(/^@/, '') } : {}),
          ...(title !== member.title ? { title } : {}),
          ...(team.trim() !== member.team ? { team: team.trim() } : {}),
          ...(role !== member.role ? { role } : {}),
        }),
      'Saved',
    );
  };

  const pickTitle = (t: TitleKey) => {
    setTitle(t);
    if (role !== 'admin') setRole(TITLES[t].access);
  };

  return (
    <Sheet open={!!member} onClose={onClose} title="Manage member">
      <div className="stack">
        <div className="row" style={{ gap: 12 }}>
          <Avatar member={member} size={56} />
          <div className="grow" style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 17 }} className="ellipsis">
              {member.preferredName}
            </div>
            <div className="small muted">@{member.nickname}</div>
            <div className="row" style={{ gap: 4, marginTop: 4 }}>
              <TitleTag t={member.title} />
              <StatusTag m={member} />
            </div>
          </div>
        </div>
        {member.status !== 'active' && member.statusReason && <div className="small" style={{ padding: 10, borderRadius: 12, background: 'var(--sand-2)' }}>Reason: {member.statusReason}</div>}

        <div className="field">
          <label htmlFor="adm-name">Preferred name</label>
          <input id="adm-name" className="input" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="adm-nick">Nickname</label>
          <input id="adm-nick" className="input" maxLength={21} value={nick} onChange={(e) => setNick(e.target.value)} autoCapitalize="none" autoCorrect="off" />
          {nick.trim() && nickErr && <span className="error-text">{nickErr}</span>}
        </div>
        <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
          <div className="field grow">
            <span className="label">Job</span>
            <ChoiceField label="Job" value={title} options={TITLE_ORDER.map((t) => ({ value: t, label: TITLES[t].label }))} onChange={pickTitle} />
          </div>
          <div className="field grow">
            <label htmlFor="adm-team">Team or campaign</label>
            <input id="adm-team" className="input" maxLength={40} placeholder="Example: Night Owls" value={team} onChange={(e) => setTeam(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <span className="label">Access</span>
          <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr 1fr' }} role="radiogroup" aria-label="Access">
            {ACCESS.map((a) => (
              <button key={a.value} role="radio" aria-checked={role === a.value} className={role === a.value ? 'on' : ''} onClick={() => setRole(a.value)}>
                {a.label}
              </button>
            ))}
          </div>
          <span className="hint">{ACCESS.find((a) => a.value === role)?.hint}</span>
        </div>
        <button className="btn btn-primary btn-lg btn-block" onClick={save} disabled={!dirty || !!busy}>
          {busy === 'save' ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : 'Save changes'}
        </button>

        {!self && (
          <div className="stack" style={{ gap: 8, marginTop: 6, padding: 12, borderRadius: 16, border: '1.5px solid var(--line-2)' }}>
            <strong style={{ fontSize: 14 }}>Access to Memoo</strong>
            {member.status === 'active' ? (
              <>
                <input className="input" maxLength={200} placeholder="Reason (optional, only admins see it)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" />
                <div className="row" style={{ gap: 8 }}>
                  <button
                    className="btn btn-soft grow"
                    disabled={!!busy}
                    style={{ color: '#7A5A00', background: '#FDF3C7' }}
                    onClick={async () => {
                      if (await ask(`Suspend ${member.preferredName}?`, 'Suspend', 'They are signed out and cannot use Memoo until you reactivate them. Their posts stay.'))
                        void run('suspend', () => adminAction({ action: 'suspend', uid: member.uid, reason }), `${member.preferredName} is suspended`);
                    }}
                  >
                    {busy === 'suspend' ? <Bubbles size={26} /> : 'Suspend'}
                  </button>
                  <button
                    className="btn btn-danger grow"
                    disabled={!!busy}
                    onClick={async () => {
                      if (await ask(`Remove ${member.preferredName}?`, 'Remove', 'They lose access right away and disappear from the team. This Google account cannot join again unless you restore it.'))
                        void run('remove', () => adminAction({ action: 'remove', uid: member.uid, reason }), `${member.preferredName} was removed`);
                    }}
                  >
                    {busy === 'remove' ? <Bubbles size={26} a="#fff" b="#FECACA" /> : 'Remove'}
                  </button>
                </div>
                <span className="hint">Suspend is for a pause (leave, investigation). Remove is for someone who left the company.</span>
              </>
            ) : (
              <button className="btn btn-primary btn-block" disabled={!!busy} onClick={() => void run('reactivate', () => adminAction({ action: 'reactivate', uid: member.uid }), `${member.preferredName} can use Memoo again`)}>
                {busy === 'reactivate' ? <Bubbles size={26} a="#fff" b="#FDE7D3" /> : member.status === 'suspended' ? 'Reactivate' : 'Restore access'}
              </button>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}

const ACTION_TEXT: Record<AdminLogEntry['action'], string> = { update: 'changed', suspend: 'suspended', reactivate: 'reactivated', remove: 'removed' };

function History({ people }: { people: Member[] }) {
  const [log, setLog] = useState<AdminLogEntry[] | null>(null);
  useEffect(() => watchAdminLog(setLog, () => setLog([])), []);
  const byId = (uid: string) => people.find((p) => p.uid === uid);
  return (
    <div className="pad stack" style={{ gap: 8 }}>
      {log === null && <Bubbles size={40} label="Loading history" />}
      {log && log.length === 0 && <Empty title="No admin actions yet">Changes to roles, jobs, nicknames and access appear here.</Empty>}
      {log?.map((e) => {
        const actor = byId(e.actorId);
        const target = byId(e.targetId);
        return (
          <div key={e.id} className="card row" style={{ gap: 12, padding: 12 }}>
            <Avatar member={target} size={40} />
            <div className="grow" style={{ fontSize: 14, lineHeight: 1.35 }}>
              <strong>{actor?.preferredName ?? 'An admin'}</strong> {ACTION_TEXT[e.action]} <strong>{target?.preferredName ?? 'someone'}</strong>
              {e.detail && <span className="muted">: {e.detail}</span>}
              <span className="small muted" style={{ display: 'block', marginTop: 2 }}>
                {shortTime(e.at)}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ClockSettings() {
  const { toast } = useApp();
  const [c, setC] = useState<ClockConfig | null>(null);
  useEffect(() => {
    getClockConfig()
      .then(setC)
      .catch(() => setC({ on: true, from: '11:00', to: '19:00' }));
  }, []);
  if (!c) return null;
  const save = (next: ClockConfig) => {
    setC(next);
    saveClockConfig(next)
      .then(() => toast("Memoo o'clock saved. It applies from tomorrow."))
      .catch((e) => toast(errorText(e)));
  };
  return (
    <div className="card stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>Memoo o'clock</strong>
        <Toggle label="Memoo o'clock" on={c.on} onChange={(on) => save({ ...c, on })} />
      </div>
      <span className="hint">Once a day, at a random moment between these hours (Madagascar time), everyone gets 2 minutes to post a photo.</span>
      {c.on && (
        <div className="row">
          <input type="time" className="input grow" aria-label="From" value={c.from} onChange={(e) => setC({ ...c, from: e.target.value })} onBlur={() => c.from < c.to ? save(c) : toast('The start must be before the end')} />
          <input type="time" className="input grow" aria-label="To" value={c.to} onChange={(e) => setC({ ...c, to: e.target.value })} onBlur={() => c.from < c.to ? save(c) : toast('The start must be before the end')} />
        </div>
      )}
    </div>
  );
}

function Settings() {
  const me = useMe();
  const { toast } = useApp();
  const [code, setCode] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [song, setSong] = useState<File | null>(null);
  const [songTitle, setSongTitle] = useState('');
  const [songArtist, setSongArtist] = useState('');
  const [songSource, setSongSource] = useState('Pixabay');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    getInviteCode()
      .then((c) => setCode(c))
      .catch((e) => toast(errorText(e)))
      .finally(() => setLoaded(true));
  }, [toast]);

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

        <ClockSettings />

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

    </div>
  );
}
