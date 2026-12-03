import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { NewPostSheet } from './NewPostSheet';
import { useApp } from '../AppContext';

function Item({ to, icon, label, dot }: { to: string; icon: IconName; label: string; dot?: boolean }) {
  return (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
      <Icon name={icon} />
      {label}
      {dot && <span className="nav-dot" aria-label="Unread" />}
    </NavLink>
  );
}

export function BottomNav() {
  const { unreadChats } = useApp();
  const [composing, setComposing] = useState(false);
  return (
    <>
      <nav className="bottom-nav" aria-label="Main">
        <Item to="/" icon="home" label="Feed" />
        <Item to="/chats" icon="chat" label="Chats" dot={unreadChats > 0} />
        <button className="nav-fab" aria-label="New post" onClick={() => setComposing(true)}>
          <Icon name="plus" size={26} stroke={2.4} />
        </button>
        <Item to="/humeur" icon="smile" label="Humeur" />
        <Item to="/me" icon="user" label="Me" />
      </nav>
      <NewPostSheet open={composing} onClose={() => setComposing(false)} />
    </>
  );
}
