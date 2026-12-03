import { Link, useNavigate } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon, type IconName } from '../components/Icon';
import { Wordmark } from '../components/Logo';
import { BackButton } from '../components/ui';
import { ABOUT } from '../config/about';
import { openDirect } from '../data/chat';
import { errorText } from '../data/util';

function LinkRow({ icon, bg, fg, title, sub, href, onClick }: { icon: IconName; bg: string; fg: string; title: string; sub: string; href?: string; onClick?: () => void }) {
  const inner = (
    <>
      <span className="icon-btn" style={{ width: 36, height: 36, borderRadius: 10, background: bg, color: fg }}>
        <Icon name={icon} size={18} />
      </span>
      <span className="grow">
        <span className="title" style={{ display: 'block', fontSize: 14 }}>
          {title}
        </span>
        <span className="sub" style={{ fontSize: 12 }}>
          {sub}
        </span>
      </span>
    </>
  );
  const style = { background: 'var(--sand-2)', borderRadius: 14, minHeight: 56 };
  return href ? (
    <a className="list-item" style={style} href={href} target="_blank" rel="noreferrer">
      {inner}
    </a>
  ) : (
    <button className="list-item" style={style} onClick={onClick}>
      {inner}
    </button>
  );
}

export function About() {
  const me = useMe();
  const { members, toast } = useApp();
  const nav = useNavigate();
  const maker = members.find((m) => m.uid === ABOUT.makerUid) ?? members.find((m) => m.handleLower === ABOUT.makerNickname);

  const messageMaker = async () => {
    if (!maker) return toast('The maker has not joined yet');
    if (maker.uid === me.uid) return toast('That is you');
    try {
      nav(`/chats/${await openDirect(me.uid, maker.uid)}`);
    } catch (e) {
      toast(errorText(e));
    }
  };

  return (
    <main className="screen no-nav">
      <header className="topbar">
        <BackButton />
        <h1>About</h1>
      </header>
      <div className="pad stack">
        <div className="card stack" style={{ background: 'var(--ink)', color: '#F4F1EC', padding: 20 }}>
          <Wordmark size={30} dark />
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: '#D8DBE2' }}>
            I built Memoo because we kept missing important messages under 80 unread on Messenger. Here, nothing that matters gets lost, and our memories stay together.
          </p>
        </div>

        <div className="card stack">
          <span className="section-label" style={{ margin: 0 }}>
            Made by
          </span>
          <Link to={maker ? `/u/${maker.uid}` : '#'} className="row" style={{ textDecoration: 'none', color: 'inherit' }}>
            <Avatar member={maker} name={ABOUT.makerName} size={54} />
            <div className="grow">
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                {maker?.preferredName ?? ABOUT.makerName} <span className="muted" style={{ fontWeight: 400 }}>@{maker?.nickname ?? ABOUT.makerNickname}</span>
              </div>
              <div className="small" style={{ color: 'var(--ink-soft)' }}>
                {ABOUT.makerLine}
              </div>
            </div>
          </Link>
          <div className="stack" style={{ gap: 8 }}>
            {ABOUT.lilyMarketUrl && <LinkRow icon="bag" bg="var(--teal-soft)" fg="var(--teal)" title="Lily Market" sub="My marketplace, buy and sell in Madagascar" href={ABOUT.lilyMarketUrl} />}
            {ABOUT.musicUrl && <LinkRow icon="music" bg="var(--clay-soft)" fg="var(--clay)" title={ABOUT.musicLabel} sub="Listen to my songs" href={ABOUT.musicUrl} />}
            <LinkRow icon="chat" bg="#E8E1F7" fg="#4C2F99" title="Message me" sub="Bugs, ideas, or you want an app like this" onClick={messageMaker} />
          </div>
        </div>

        <div className="card row" style={{ alignItems: 'flex-start' }}>
          <span className="icon-btn" style={{ width: 36, height: 36, background: 'var(--teal-soft)', color: 'var(--teal)' }}>
            <Icon name="shield" size={18} />
          </span>
          <div className="grow">
            <div style={{ fontWeight: 700, fontSize: 14 }}>My promise</div>
            <div className="small" style={{ color: 'var(--ink-soft)', lineHeight: 1.45 }}>
              Your messages and photos stay in Memoo. They are never used for ads, never sold, never shared with Lily Market or anyone else.
            </div>
          </div>
        </div>

        <p className="small muted" style={{ textAlign: 'center' }}>
          Memoo {ABOUT.version} · For our team only. Not an official company app.
        </p>
      </div>
    </main>
  );
}
