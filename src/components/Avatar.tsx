import { useContext, useState } from 'react';
import { AppStateContext } from '../AppContext';
import { badgesOf } from '../data/champions';
import { BadgeIcon } from './Badges';
import { activeMood, moodStyle } from '../lib/catalog';
import { initials } from '../lib/ids';
import type { Member } from '../data/types';

const PALETTE = [
  ['#CFE3F5', '#1E4E79'],
  ['#F3D9E6', '#7A2150'],
  ['#D7EFE8', '#0A5E4D'],
  ['#FDE7D3', '#9A3412'],
  ['#E8E1F7', '#4C2F99'],
  ['#E9E3C8', '#5B4A0F'],
];

function colorsFor(seed: string): string[] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

interface Props {
  member?: Member | null;
  name?: string;
  photoURL?: string | null;
  size?: number;
  showMood?: boolean;
  online?: boolean;
  /** Show this week's champion badge (on by default for avatars of 34 px and more). */
  badge?: boolean;
}

export function Avatar({ member, name, photoURL, size = 40, showMood = false, online = false, badge = true }: Props) {
  const [broken, setBroken] = useState(false);
  const app = useContext(AppStateContext);
  const champ = badge && size >= 34 && member && app ? badgesOf(app.champions, member.uid)[0] : undefined;
  const bs = Math.round(Math.min(40, Math.max(15, size * 0.38)));
  const label = member?.preferredName ?? name ?? '?';
  const src = (member?.photoURL ?? photoURL) || null;
  const [bg, fg] = colorsFor(member?.uid ?? label);
  const mood = showMood ? activeMood(member?.mood) : null;
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.36), background: src && !broken ? 'var(--sand)' : bg, color: fg }}
      aria-hidden="true"
    >
      {src && !broken ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : initials(label)}
      {mood && <span className="ring" style={{ borderColor: moodStyle(mood).color }} />}
      {online && <span className="online" />}
      {champ && (
        <span className="avatar-badge" style={online ? { top: -bs * 0.15, right: -bs * 0.15 } : { bottom: -bs * 0.15, right: -bs * 0.15 }}>
          <BadgeIcon kind={champ} size={bs} />
        </span>
      )}
    </span>
  );
}

export function FaceStack({ members, size = 24 }: { members: (Member | undefined)[]; size?: number }) {
  return (
    <span className="face-stack">
      {members.filter(Boolean).map((m) => (
        <span key={m!.uid} style={{ borderRadius: '50%', boxShadow: '0 0 0 2px var(--paper)', display: 'inline-flex' }}>
          <Avatar member={m} size={size} />
        </span>
      ))}
    </span>
  );
}
