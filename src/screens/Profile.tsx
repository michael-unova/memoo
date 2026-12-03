import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { CalendarView } from '../components/CalendarView';
import { Icon, type IconName } from '../components/Icon';
import { usePushState } from '../components/PushBanner';
import { BackButton, Empty, MoodChip } from '../components/ui';
import { openDirect } from '../data/chat';
import { watchPresence, type Presence } from '../data/presence';
import { disablePush, enablePush } from '../data/push';
import { errorText } from '../data/util';
import { shortTime } from '../lib/time';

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
  const { memberById, toast, logout } = useApp();
  const nav = useNavigate();
  const uid = params.uid ?? me.uid;
  const isMe = uid === me.uid;
  const member = memberById(uid);
  const [presence, setPresence] = useState<Presence | null>(null);
  const [push, refreshPush] = usePushState();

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
          <h1 className="title-lg" style={{ fontSize: 24 }}>
            {member.preferredName}
          </h1>
          <div className="muted" style={{ fontSize: 14 }}>
            @{member.nickname}
            {member.role !== 'member' && (
              <span className="tag" style={{ marginLeft: 8, background: 'var(--ink)', color: '#fff' }}>
                {member.role === 'admin' ? 'Admin' : 'Team lead'}
              </span>
            )}
          </div>
          {!isMe && (
            <div className="small" style={{ marginTop: 4, color: presence?.online ? 'var(--teal)' : 'var(--muted)' }}>
              {presence?.online ? 'Online now' : presence?.at ? `Last seen ${shortTime(presence.at)}` : ''}
            </div>
          )}
        </div>
        <MoodChip member={member} />
        {member.bio && <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-soft)' }}>{member.bio}</p>}
      </div>

      <div className="pad stack" style={{ marginTop: 16 }}>
        <CalendarView uid={uid} isMe={isMe} name={member.preferredName} />

        {isMe && (
          <div className="list">
            <Row icon="smile" label="Set my humeur" to="/humeur" />
            <Row icon="bell" label={push === 'on' ? 'Notifications: on' : 'Turn on notifications'} onClick={togglePush} />
            <Row icon="share" label="Install Memoo on my phone" to="/install" />
            <Row icon="info" label="About Memoo" to="/about" />
            {me.role === 'admin' && <Row icon="shield" label="Team admin" to="/admin" />}
            <Row icon="logout" label="Sign out" onClick={() => logout()} tone="#A11D1D" />
          </div>
        )}
      </div>
    </main>
  );
}
