import { People } from '../src/screens/Admin';
import { DialogProvider } from '../src/components/Dialog';
import type { Member } from '../src/data/types';

const base: Member = { uid: 'me', preferredName: 'Michael', nickname: 'mike', handleLower: 'mike', photoURL: null, bio: '', role: 'admin', title: 'sup', team: 'Night Owls', status: 'active', statusReason: '', mood: null, createdAt: 0 };
const people: Member[] = [
  base,
  { ...base, uid: 'a', preferredName: 'Fanja', nickname: 'fanjou', handleLower: 'fanjou', role: 'member', title: 'agent' },
  { ...base, uid: 'b', preferredName: 'Hery', nickname: 'captain', handleLower: 'captain', role: 'lead', title: 'teamlead' },
  { ...base, uid: 'c', preferredName: 'Nirina', nickname: 'nini', handleLower: 'nini', role: 'lead', title: 'cdp', team: 'Amazon FR' },
  { ...base, uid: 'd', preferredName: 'Toky', nickname: 'tokyboy', handleLower: 'tokyboy', role: 'member', title: 'agent', status: 'suspended', statusReason: 'On leave until January' },
  { ...base, uid: 'e', preferredName: 'Andry', nickname: 'dryd', handleLower: 'dryd', role: 'lead', title: 'manager', team: '' },
];

export function AdminSmoke() {
  return (
    <DialogProvider>
      <main className="screen">
        <header className="topbar">
          <h1>Team admin</h1>
        </header>
        <People people={people} />
      </main>
    </DialogProvider>
  );
}
