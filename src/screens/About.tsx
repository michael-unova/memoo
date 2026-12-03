import { useNavigate } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon, type IconName } from '../components/Icon';
import { LogoMark } from '../components/Logo';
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

const FEATURES: { icon: IconName; title: string; text: string; bg: string; fg: string }[] = [
  { icon: 'bell', title: 'Urgent first', text: 'Leads post Urgent, Dress code and Event news.', bg: '#FEE2E2', fg: '#B91C1C' },
  { icon: 'eye', title: 'Seen by', text: 'Know who has read a post, no button to tap.', bg: 'var(--teal-soft)', fg: 'var(--teal)' },
  { icon: 'chat', title: 'Chats', text: 'Messages, groups, photos and voice notes.', bg: '#E8E1F7', fg: '#4C2F99' },
  { icon: 'calendar', title: 'My week', text: 'Your shifts and days off, Sunday to Saturday.', bg: '#DCE8F5', fg: '#1E4E79' },
  { icon: 'image', title: 'Memories', text: 'Stories, humeur and event albums.', bg: 'var(--clay-soft)', fg: 'var(--clay)' },
  { icon: 'game', title: 'Play and share', text: 'Ideas with votes, live chess and loto.', bg: '#FDF3C7', fg: '#7A5A00' },
];

export function About() {
  const me = useMe();
  const { members, toast } = useApp();
  const nav = useNavigate();
  const maker = members.find((m) => m.role === 'admin' && /rovaniaina|ratsimbazafy/i.test(m.preferredName)) ?? members.find((m) => m.role === 'admin');

  const messageMaker = async () => {
    if (!maker) return toast('The developer has not joined yet');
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
        <div className="card stack" style={{ background: 'var(--ink)', color: '#F4F1EC', padding: '22px 20px', alignItems: 'center', textAlign: 'center' }}>
          <LogoMark size={96} />
          <span style={{ fontFamily: 'var(--display)', fontSize: 30, fontWeight: 700, letterSpacing: -1 }}>memoo</span>
          <span style={{ fontSize: 14, color: '#A9AEBB' }}>Have fun and live before you die.</span>
        </div>


        <div className="card stack" style={{ gap: 12 }}>
          <span className="section-label" style={{ margin: 0 }}>
            What is Memoo?
          </span>
          <span style={{ fontSize: 15, lineHeight: 1.5 }}>
            Memoo is our team's own space. Important news no longer gets lost in 80 Messenger messages: urgent posts stand out, you see who has seen them, and everyone finds their week's schedule in one place.
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            {FEATURES.map((f) => (
              <div key={f.title} className="row" style={{ alignItems: 'flex-start', gap: 8, padding: 10, borderRadius: 14, background: 'var(--sand-2)' }}>
                <span className="icon-btn" style={{ width: 30, height: 30, borderRadius: 9, background: f.bg, color: f.fg, flexShrink: 0 }}>
                  <Icon name={f.icon} size={16} />
                </span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 700, fontSize: 13 }}>{f.title}</span>
                  <span className="small" style={{ color: 'var(--ink-soft)', lineHeight: 1.35 }}>
                    {f.text}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="card stack" style={{ alignItems: 'center', textAlign: 'center', padding: 18 }}>
          <span className="section-label" style={{ margin: 0 }}>
            Designed and developed by
          </span>
          <span style={{ borderRadius: '50%', boxShadow: '0 0 0 3px var(--paper), 0 0 0 5px var(--teal)', display: 'inline-flex' }}>
            {maker ? (
              <Avatar member={maker} size={76} />
            ) : (
              <span className="avatar" style={{ width: 76, height: 76, fontSize: 26, fontFamily: 'var(--display)' }}>
                {ABOUT.makerInitials}
              </span>
            )}
          </span>
          <strong style={{ fontFamily: 'var(--display)', fontSize: 20, lineHeight: 1.2 }}>
            {ABOUT.makerShortName}
            <br />
            {ABOUT.makerName.replace(ABOUT.makerShortName, '').trim()}
          </strong>
          <span className="small" style={{ color: 'var(--ink-soft)', lineHeight: 1.45 }}>
            {ABOUT.makerLine}
          </span>
          <div className="stack" style={{ gap: 8, width: '100%', textAlign: 'left' }}>
            {ABOUT.linkedinUrl && <LinkRow icon="briefcase" bg="#DCE8F5" fg="#1E4E79" title="LinkedIn" sub="Connect with me or contact me" href={ABOUT.linkedinUrl} />}
            {ABOUT.lilyMarketUrl && <LinkRow icon="bag" bg="var(--teal-soft)" fg="var(--teal)" title="Lily Market" sub="Buy and sell in Madagascar" href={ABOUT.lilyMarketUrl} />}
            {ABOUT.musicUrl && <LinkRow icon="music" bg="var(--clay-soft)" fg="var(--clay)" title={ABOUT.musicLabel} sub="Listen to my songs" href={ABOUT.musicUrl} />}
            <LinkRow icon="chat" bg="#E8E1F7" fg="#4C2F99" title="Message me" sub="Ideas, bugs, or an app like this" onClick={messageMaker} />
          </div>
        </div>

        <div className="card row" style={{ alignItems: 'flex-start' }}>
          <span className="icon-btn" style={{ width: 36, height: 36, background: 'var(--teal-soft)', color: 'var(--teal)' }}>
            <Icon name="shield" size={18} />
          </span>
          <div className="grow">
            <div style={{ fontWeight: 700, fontSize: 14 }}>Privacy promise</div>
            <div className="small" style={{ color: 'var(--ink-soft)', lineHeight: 1.45 }}>
              Your messages and photos stay in Memoo. They are never used for ads, never sold, never shared with Lily Market or anyone else.
            </div>
          </div>
        </div>

        <p className="small muted" style={{ textAlign: 'center', lineHeight: 1.5 }}>
          Memoo {ABOUT.version} · © {ABOUT.year} {ABOUT.makerName}
          <br />
          For our team only. Not an official company app.
        </p>
      </div>
    </main>
  );
}
