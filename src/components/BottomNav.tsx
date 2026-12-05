import { NavLink, useLocation } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { useApp } from '../AppContext';

function Item({ to, icon, label, dot, count, also }: { to: string; icon: IconName; label: string; dot?: boolean; count?: number; also?: string }) {
  const loc = useLocation();
  const extra = !!also && loc.pathname.startsWith(also);
  return (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => `nav-item${isActive || extra ? ' active' : ''}`}>
      <span className="nav-pill">
        <Icon name={icon} />
      </span>
      {label}
      {count ? (
        <span className="nav-count" aria-label={`${count} new message${count > 1 ? 's' : ''}`}>
          {count > 99 ? '99+' : count}
        </span>
      ) : (
        dot && <span className="nav-dot" aria-label="Unread" />
      )}
    </NavLink>
  );
}

export function BottomNav() {
  const { unreadMessages } = useApp();
  return (
    <nav className="bottom-nav" aria-label="Main">
      <Item to="/" icon="home" label="Feed" />
      <Item to="/chats" icon="chat" label="Chats" count={unreadMessages} />
      <Item to="/albums" icon="image" label="Albums" />
      <Item to="/games" icon="game" label="Games" />
      <Item to="/me" icon="user" label="Me" also="/space" />
    </nav>
  );
}
