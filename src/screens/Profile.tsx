import { isNativeApp } from '../lib/native';
import { TITLES } from '../lib/catalog';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { CalendarView } from '../components/CalendarView';
import { Icon, type IconName } from '../components/Icon';
import { usePushState } from '../components/PushBanner';
import { BackButton, Empty, MoodChip, Sheet } from '../components/ui';
import { Bubbles } from '../components/Loader';
import { openDirect } from '../data/chat';
import { watchPresence, type Presence } from '../data/presence';
import { disablePush, enablePush } from '../data/push';
import { errorText } from '../data/util';
import { shortTime } from '../lib/time';
import { BadgeIcon, NameBadges } from '../components/Badges';
import { watchClockStats, type ClockStats } from '../data/clock';
import { CHAMP_GAMES, CHAMP_TITLE, badgesOf, watchStats, NO_STATS, type PlayerStats } from '../data/champions';
import { watchNotes, watchReminders, watchTasks } from '../data/space';
import { GAME_INFO, createGame } from '../data/games';
import { isoOf } from '../lib/money';
import type { GameType } from '../data/types';

function MySpaceCard({ uid }: { uid: string }) {
  const [notes, setNotes] = useState(0);
  const [today, setToday] = useState(0);
  const [next, setNext] = useState<number | null>(null);
  useEffect(() => watchNotes(uid, (l) => setNotes(l.length), () => setNotes(0)), [uid]);
  useEffect(() => {
    const d = isoOf(new Date());
    return watchTasks(uid, (l) => setToday(l.filter((t) => !t.done && t.due && t.due <= d).length), () => setToday(0));
  }, [uid]);
  useEffect(() => watchReminders(uid, (l) => setNext(l.find((r) => r.at > Date.now())?.at ?? null), () => setNext(null)), [uid]);
  const nextText = next == null ? 'None' : isoOf(new Date(next)) === isoOf(new Date()) ? new Date(next).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : new Date(next).toLocaleDateString('en-GB', { weekday: 'short' });
  return (
    <Link to="/space" className="space-card">
      <span className="row" style={{ justifyContent: 'space-between' }}>
        <b style={{ fontFamily: 'var(--display)', fontSize: 20 }}>My space</b>
        <Icon name="chevron" size={20} style={{ color: '#7FD8C2' }} />
      </span>
      <span className="space-stats">
        <span>
          <b>{notes}</b>
          <small>Notes</small>
        </span>
        <span>
          <b>{today}</b>
          <small>Tasks today</small>
        </span>
        <span>
          <b>{nextText}</b>
          <small>Next reminder</small>
        </span>
      </span>
      <span className="small" style={{ color: '#B9BDC8' }}>
        Notes, to-do, reminders, my balance and group trips
      </span>
    </Link>
  );
}

function ClockLink({ uid }: { uid: string }) {
  const [c, setC] = useState<ClockStats | null>(null);
  useEffect(() => watchClockStats(uid, setC), [uid]);
  if (!c || c.total === 0) return null;
  return (
    <Link to={`/clock/album/${uid}`} className="card row link-card">
      <Icon name="clock" size={20} />
      <span className="grow" style={{ minWidth: 0 }}>
        <b style={{ display: 'block' }}>Memoo o'clock</b>
        <span className="small muted">
          {c.total} photo{c.total === 1 ? '' : 's'}
          {c.streak > 0 ? ` · 🔥 ${c.streak} days in a row` : ''}
        </span>
      </span>
      <Icon name="chevron" size={18} style={{ color: 'var(--faint)' }} />
    </Link>
  );
}

function Trophies({ stats }: { stats: PlayerStats }) {
  const fav = Object.entries(stats.played).sort((a, b) => b[1] - a[1])[0]?.[0] as GameType | undefined;
  const trophies = [...CHAMP_GAMES.filter((g) => (stats.champion[g] ?? 0) > 0).map((g) => ({ kind: g, title: CHAMP_TITLE[g].title, sub: `${stats.champion[g]} time${stats.champion[g] === 1 ? '' : 's'}` })), ...(stats.bestStreak >= 3 ? [{ kind: 'streak' as const, title: 'Win streak', sub: `${stats.bestStreak} in a row` }] : [])];
  if (stats.games === 0 && trophies.length === 0) return null;
  return (
    <section className="stack" style={{ gap: 8 }} aria-label="Games">
      {trophies.length > 0 && (
        <>
          <span className="section-label" style={{ margin: '4px 4px 0' }}>
            Trophies
          </span>
          <div className="trophies">
            {trophies.map((t) => (
              <span key={t.kind} className="trophy">
                <BadgeIcon kind={t.kind} size={40} />
                <b>{t.title}</b>
                <small>{t.sub}</small>
              </span>
            ))}
          </div>
        </>
      )}
      <div className="card stat-row">
        <span>
          <b>{stats.games}</b>
          <small>games</small>
        </span>
        <span>
          <b>{stats.wins}</b>
          <small>wins</small>
        </span>
        <span>
          <b>{fav && GAME_INFO[fav] ? GAME_INFO[fav].label : '-'}</b>
          <small>favourite</small>
        </span>
      </div>
    </section>
  );
}

function Row({ icon, label, to, onClick, tone }: { icon: IconName; label: string; to?: string; onClick?: () => void; tone?: string }) {
  const inner = (
    <>
      <span className="icon-btn soft" style={{ width: 38, height: 38, color: tone ?? 'var(--ink)' }}>
        <Icon name={icon} size={19} />
      </span>
      <span className="grow title" style={{ color: tone }}>
        {label}
      </span>
      <Icon name="chevron" size={18} style={{ color: 'var(--faint)' }} />
    </>
  );
  return to ? (
    <Link to={to} className="list-item">
      {inner}
    </Link>
  ) : (
    <button className="list-item" onClick={onClick}>
      {inner}
    </button>
  );
}

export function Profile() {
  const params = useParams();
  const me = useMe();
  const { memberById, toast, logout, user } = useApp();
  const [confirmOut, setConfirmOut] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const nav = useNavigate();
  const uid = params.uid ?? me.uid;
  const isMe = uid === me.uid;
  const member = memberById(uid);
  const [presence, setPresence] = useState<Presence | null>(null);
  const [push, refreshPush] = usePushState();
  const [stats, setStats] = useState<PlayerStats>(NO_STATS);
  const [challenge, setChallenge] = useState(false);
  const { champions } = useApp();
  useEffect(() => watchStats(uid, setStats), [uid]);

  useEffect(() => (isMe ? undefined : watchPresence(uid, setPresence)), [uid, isMe]);

  if (!member) {
    return (
      <main className="screen">
        <header className="topbar">
          <BackButton />
          <h1>Profile</h1>
        </header>
        <Empty title="This person is no longer in the team" />
      </main>
    );
  }

  const message = async () => {
    try {
      nav(`/chats/${await openDirect(me.uid, uid)}`);
    } catch (e) {
      toast(errorText(e));
    }
  };

  const togglePush = async () => {
    try {
      if (push === 'on') {
        await disablePush(me.uid);
        toast('Notifications are off on this phone');
      } else if (push === 'needs-install') {
        nav('/install');
        return;
      } else if (push === 'blocked') {
        toast('Notifications are blocked. Allow them in your browser settings.');
        return;
      } else if (push === 'unsupported') {
        toast('This browser cannot receive notifications.');
        return;
      } else {
        await enablePush(me.uid);
        toast('Notifications are on');
      }
    } catch (e) {
      toast(errorText(e));
    } finally {
      refreshPush();
    }
  };

  return (
    <main className="screen">
      <div className="cover" style={{ paddingTop: 'var(--safe-top)' }}>
        {!isMe && (
          <div style={{ padding: '10px 8px' }}>
            <span style={{ color: '#fff', display: 'inline-flex' }}>
              <BackButton />
            </span>
          </div>
        )}
      </div>
      <div className="profile-head">
        <div className="row" style={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <span style={{ borderRadius: '50%', boxShadow: '0 0 0 4px var(--sand)', display: 'inline-flex' }}>
            <Avatar member={member} size={96} showMood online={!!presence?.online} />
          </span>
          {isMe ? (
            <Link to="/me/edit" className="btn btn-ghost" style={{ background: 'var(--paper)', height: 40 }}>
              Edit profile
            </Link>
          ) : (
            <button className="btn btn-primary" style={{ height: 40 }} onClick={message}>
              <Icon name="chat" size={18} /> Message
            </button>
          )}
        </div>
        <div>
          <h1 className="title-lg row" style={{ fontSize: 24, gap: 6 }}>
            {member.preferredName}
            <NameBadges uid={uid} size={22} />
          </h1>
          <div className="muted" style={{ fontSize: 14 }}>
            @{member.nickname}
          </div>
          <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
            <span className="tag" style={{ background: TITLES[member.title].bg, color: TITLES[member.title].fg }}>
              {TITLES[member.title].label}
            </span>
            {member.team && (
              <span className="tag" style={{ background: 'var(--sand-2)', color: 'var(--ink-soft)' }}>
                {member.team}
              </span>
            )}
            {member.role === 'admin' && (
              <span className="tag" style={{ background: 'var(--ink)', color: '#fff' }}>
                Admin
              </span>
            )}
          </div>
          {!isMe && (
            <div className="small" style={{ marginTop: 4, color: presence?.online ? 'var(--teal)' : 'var(--muted)' }}>
              {presence?.online ? 'Online now' : presence?.at ? `Last seen ${shortTime(presence.at)}` : ''}
            </div>
          )}
        </div>
        {badgesOf(champions, uid).map((g) => (
          <span key={g} className="champ-chip">
            <Icon name="trophy" size={15} /> {CHAMP_TITLE[g].title} this week
          </span>
        ))}
        <MoodChip member={member} />
        {member.bio && <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-soft)' }}>{member.bio}</p>}
      </div>

      <div className="pad stack" style={{ marginTop: 16 }}>
        {isMe && <MySpaceCard uid={uid} />}
        {!isMe && (
          <button className="btn btn-soft btn-block" onClick={() => setChallenge(true)}>
            <Icon name="game" size={18} /> Challenge {member.preferredName.split(' ')[0]}
          </button>
        )}
        <CalendarView uid={uid} isMe={isMe} name={member.preferredName} />
        <Trophies stats={stats} />
        <ClockLink uid={uid} />

        {isMe && (
          <div className="list">
            <Row icon="smile" label="Set my humeur" to="/humeur" />
            <Row icon="bell" label={push === 'on' ? 'Notifications: on' : 'Turn on notifications'} onClick={togglePush} />
            {!isNativeApp && <Row icon="share" label="Install Memoo on my phone" to="/install" />}
            <Row icon="info" label="About Memoo" to="/about" />
            {me.role === 'admin' && <Row icon="shield" label="Team admin" to="/admin" />}
            <Row icon="logout" label="Sign out" onClick={() => setConfirmOut(true)} tone="#A11D1D" />
          </div>
        )}
      </div>

      <Sheet open={challenge} onClose={() => setChallenge(false)} title={`Challenge ${member.preferredName}`}>
        <div className="list" style={{ background: 'var(--sand-2)' }}>
          {(['ludo', 'fanorona', 'dominoes', 'chess', 'morpion'] as GameType[]).map((t) => (
            <button
              key={t}
              className="list-item"
              onClick={async () => {
                setChallenge(false);
                try {
                  const id = t === 'ludo' ? await createGame(me.uid, 'ludo', [uid], { tokensPer: 2, players: 2, teams: false, pace: 'live', watchers: true }) : t === 'fanorona' ? await createGame(me.uid, 'fanorona', [uid], { pace: 'live' }) : t === 'dominoes' ? await createGame(me.uid, 'dominoes', [uid], { players: 2, teams: false, quick: true, pace: 'live', watchers: true }) : await createGame(me.uid, t, [uid]);
                  nav(`/games/${id}`);
                } catch (e) {
                  toast(errorText(e));
                }
              }}
            >
              <span className="grow">
                <span className="title" style={{ display: 'block' }}>
                  {GAME_INFO[t].label}
                </span>
                <span className="sub">{t === 'ludo' ? 'Quick game, 2 players' : t === 'fanorona' ? "Madagascar's game" : t === 'dominoes' ? 'Quick round, 2 players' : GAME_INFO[t].players}</span>
              </span>
              <Icon name="chevron" size={18} />
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet open={confirmOut} onClose={() => !leaving && setConfirmOut(false)}>
        <div className="stack" style={{ gap: 16 }}>
          <div className="row" style={{ gap: 14 }}>
            <Avatar member={me} size={52} />
            <div>
              <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 21 }}>Sign out of Memoo?</div>
              <div className="small muted">{user?.email}</div>
            </div>
          </div>
          <div className="stack small" style={{ gap: 8, background: 'var(--sand-2)', borderRadius: 14, padding: '12px 14px', color: 'var(--ink-soft)' }}>
            <span className="row" style={{ alignItems: 'flex-start', gap: 8 }}>
              <Icon name="check" size={16} style={{ color: 'var(--teal)', flexShrink: 0, marginTop: 1 }} />
              Your posts, chats and photos stay safe. Sign in again to find everything.
            </span>
            <span className="row" style={{ alignItems: 'flex-start', gap: 8 }}>
              <Icon name="bell" size={16} style={{ color: 'var(--clay)', flexShrink: 0, marginTop: 1 }} />
              This phone will stop getting notifications.
            </span>
          </div>
          <button
            className="btn btn-danger btn-lg btn-block"
            disabled={leaving}
            onClick={async () => {
              setLeaving(true);
              await logout().catch((e) => {
                toast(errorText(e));
                setLeaving(false);
              });
            }}
          >
            {leaving ? <Bubbles size={30} a="#A11D1D" b="#C2410C" /> : 'Sign out'}
          </button>
          <button className="btn btn-soft btn-block" onClick={() => setConfirmOut(false)} disabled={leaving}>
            Stay signed in
          </button>
        </div>
      </Sheet>
    </main>
  );
}
