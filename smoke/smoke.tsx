import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Suspense, lazy } from 'react';
import { AppStateContext, type AppState } from '../src/AppContext';
import { BottomNav } from '../src/components/BottomNav';
import { DialogProvider } from '../src/components/Dialog';
import '../src/styles.css';
import type { Member } from '../src/data/types';

const me: Member = { uid: 'me', preferredName: 'Michael', nickname: 'mike', handleLower: 'mike', photoURL: null, bio: 'Night Owls', role: 'admin', title: 'sup', team: 'Night Owls', statusReason: '', status: 'active', mood: { key: 'busy', text: '', expiresAt: Date.now() + 1e7 }, createdAt: 0 };
const fanja: Member = { ...me, uid: 'fanja', preferredName: 'Fanja', nickname: 'fanjou', handleLower: 'fanjou', role: 'member', title: 'agent', mood: { key: 'inlove', text: '', expiresAt: Date.now() + 1e7 } };
const state: AppState = {
  user: { uid: 'me', email: 'me@example.com' } as AppState['user'],
  authReady: true, me, profileReady: true, members: [me, fanja],
  memberById: (u) => [me, fanja].find((m) => m.uid === u),
  conversations: [
    { id: 'fanja_me', type: 'dm', members: ['fanja', 'me'], admins: [], name: '', photoURL: null, createdBy: 'me', lastMessage: { text: 'See you at 13:00!', senderId: 'fanja', kind: 'text', at: Date.now() - 60000 }, updatedAt: Date.now() - 60000, reads: { me: Date.now() - 3600000 }, delivered: {}, cleared: {}, unread: { me: 4 } },
    { id: 'g_team', type: 'group', members: ['fanja', 'me', 'toky'], admins: ['me'], name: 'Night Owls', photoURL: null, createdBy: 'me', lastMessage: { text: 'Pizza on Friday?', senderId: 'me', kind: 'text', at: Date.now() - 300000 }, updatedAt: Date.now() - 300000, reads: { me: Date.now(), fanja: Date.now() }, delivered: {}, cleared: {}, unread: {} },
    { id: 'me_toky', type: 'dm', members: ['me', 'toky'], admins: [], name: '', photoURL: null, createdBy: 'me', lastMessage: { text: 'Thanks', senderId: 'me', kind: 'text', at: Date.now() - 900000 }, updatedAt: Date.now() - 900000, reads: { me: Date.now() }, delivered: { toky: Date.now() }, cleared: {}, unread: {} },
  ], unreadChats: 1, unreadMessages: 4, notes: [{ id: 'n1', type: 'urgent', actorId: 'fanja', text: 'Fanja posted an Urgent: Systems update at 13:00', link: '/', image: null, read: false, createdAt: Date.now() - 120000 }, { id: 'n2', type: 'reaction', actorId: 'fanja', text: 'Fanja reacted \u2764\uFE0F to your post', link: '/', image: null, read: true, createdAt: Date.now() - 86400000 }], unreadNotes: 1, toast: (t) => console.log('toast', t), logout: async () => undefined,
};
const screens: Record<string, React.LazyExoticComponent<() => JSX.Element>> = {
  feed: lazy(() => import('../src/screens/Feed').then((m) => ({ default: m.Feed }))),
  chats: lazy(() => import('../src/screens/Chats').then((m) => ({ default: m.Chats }))),
  albums: lazy(() => import('../src/screens/Albums').then((m) => ({ default: m.Albums }))),
  games: lazy(() => import('../src/screens/Games').then((m) => ({ default: m.Games }))),
  profile: lazy(() => import('../src/screens/Profile').then((m) => ({ default: m.Profile }))),
  ideas: lazy(() => import('../src/screens/Ideas').then((m) => ({ default: m.Ideas }))),
  humeur: lazy(() => import('../src/screens/Humeur').then((m) => ({ default: m.Humeur }))),
  about: lazy(() => import('../src/screens/About').then((m) => ({ default: m.About }))),
  notifications: lazy(() => import('../src/screens/Notifications').then((m) => ({ default: m.Notifications }))),
  search: lazy(() => import('../src/screens/Search').then((m) => ({ default: m.Search }))),
  editor: lazy(() => import('./editor').then((m) => ({ default: m.EditorSmoke }))),
  msgbits: lazy(() => import('./msgbits').then((m) => ({ default: m.MsgBitsSmoke }))),
  adminpeople: lazy(() => import('./admin').then((m) => ({ default: m.AdminSmoke }))),
  admin: lazy(() => import('../src/screens/Admin').then((m) => ({ default: m.Admin }))),
};
const name = new URLSearchParams(location.search).get('s') ?? 'feed';
const S = screens[name];
document.getElementById('boot')?.remove();
createRoot(document.getElementById('root')!).render(
  <AppStateContext.Provider value={state}>
    <DialogProvider>
    <MemoryRouter initialEntries={['/']}>
      <div className="app">
        <Suspense fallback={<div>loading</div>}>
          <Routes><Route path="*" element={<S />} /></Routes>
        </Suspense>
        <BottomNav />
      </div>
    </MemoryRouter>
    </DialogProvider>
  </AppStateContext.Provider>,
);
