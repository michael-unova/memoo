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

const LILY_FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'bag', title: 'Buy and sell', text: 'Post a listing in a minute, from a phone to a sofa.' },
  { icon: 'home', title: 'Boutiques', text: 'Shops with their hours and a live Open or Closed sign.' },
  { icon: 'shield', title: 'Safe orders', text: 'Order in the app and meet the seller with a code.' },
  { icon: 'star', title: 'Gift Cards', text: 'Give a gift your loved ones spend on Lily Market.' },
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
            {ABOUT.linkedinUrl && <LinkRow icon="briefcase" bg="#DCE8F5" fg="#1E4E79" title="LinkedIn" sub="Connect with me or send me a message" href={ABOUT.linkedinUrl} />}
            {ABOUT.musicUrl && <LinkRow icon="music" bg="var(--clay-soft)" fg="var(--clay)" title={ABOUT.musicLabel} sub="Listen to my songs" href={ABOUT.musicUrl} />}
            <LinkRow icon="chat" bg="#E8E1F7" fg="#4C2F99" title="Message me" sub="Ideas, bugs, or an app like this" onClick={messageMaker} />
          </div>
        </div>

        {ABOUT.lilyMarketUrl && (
          <div className="card stack" style={{ gap: 12, padding: 18 }}>
            <span className="section-label" style={{ margin: 0 }}>
              What I built and I am proud of
            </span>
            <div className="row" style={{ gap: 12 }}>
              <span className="icon-btn" style={{ width: 52, height: 52, borderRadius: 16, background: 'var(--teal)', color: '#fff', flexShrink: 0 }}>
                <Icon name="bag" size={26} />
              </span>
              <div className="grow" style={{ minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--display)', fontSize: 22, fontWeight: 700, lineHeight: 1.1 }}>Lily Market</div>
                <div className="small" style={{ color: 'var(--teal)', fontWeight: 600 }}>
                  Simplicity, efficiency and trust
                </div>
              </div>
            </div>
            <span style={{ fontSize: 15, lineHeight: 1.5 }}>
              A marketplace made in Madagascar, for Madagascar. I designed and built it from the first line of code, with one belief: commerce should create opportunities, not barriers.
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {LILY_FEATURES.map((f) => (
                <div key={f.title} className="stack" style={{ gap: 4, padding: 10, borderRadius: 14, background: 'var(--sand-2)' }}>
                  <span className="row" style={{ gap: 6, fontWeight: 700, fontSize: 13 }}>
                    <Icon name={f.icon} size={16} style={{ color: 'var(--teal)' }} />
                    {f.title}
                  </span>
                  <span className="small" style={{ color: 'var(--ink-soft)', lineHeight: 1.35 }}>
                    {f.text}
                  </span>
                </div>
              ))}
            </div>
            <a className="btn btn-primary btn-block" href={ABOUT.lilyMarketUrl} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
              Visit Lily Market
            </a>
            <span className="small muted" style={{ textAlign: 'center' }}>
              Selling something? Post it on Lily Market today.
            </span>
          </div>
        )}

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
