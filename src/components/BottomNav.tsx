import { NavLink } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { useApp } from '../AppContext';

function Item({ to, icon, label, dot }: { to: string; icon: IconName; label: string; dot?: boolean }) {
  return (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
      <span className="nav-pill">
        <Icon name={icon} />
      </span>
      {label}
      {dot && <span className="nav-dot" aria-label="Unread" />}
    </NavLink>
  );
}

export function BottomNav() {
  const { unreadChats } = useApp();
  return (
    <nav className="bottom-nav" aria-label="Main">
      <Item to="/" icon="home" label="Feed" />
      <Item to="/chats" icon="chat" label="Chats" dot={unreadChats > 0} />
      <Item to="/albums" icon="image" label="Albums" />
      <Item to="/games" icon="game" label="Games" />
      <Item to="/me" icon="user" label="Me" />
    </nav>
  );
}
