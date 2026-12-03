import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Suspense, lazy } from 'react';
import { AppStateContext, type AppState } from '../src/AppContext';
import { BottomNav } from '../src/components/BottomNav';
import '../src/styles.css';
import type { Member } from '../src/data/types';

const me: Member = { uid: 'me', preferredName: 'Michael', nickname: 'mike', handleLower: 'mike', photoURL: null, bio: 'Night Owls', role: 'admin', status: 'active', mood: { key: 'busy', text: '', expiresAt: Date.now() + 1e7 }, createdAt: 0 };
const fanja: Member = { ...me, uid: 'fanja', preferredName: 'Fanja', nickname: 'fanjou', handleLower: 'fanjou', role: 'member', mood: { key: 'inlove', text: '', expiresAt: Date.now() + 1e7 } };
const state: AppState = {
  user: { uid: 'me', email: 'me@example.com' } as AppState['user'],
  authReady: true, me, profileReady: true, members: [me, fanja],
  memberById: (u) => [me, fanja].find((m) => m.uid === u),
  conversations: [], unreadChats: 1, toast: (t) => console.log('toast', t), logout: async () => undefined,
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
  admin: lazy(() => import('../src/screens/Admin').then((m) => ({ default: m.Admin }))),
};
const name = new URLSearchParams(location.search).get('s') ?? 'feed';
const S = screens[name];
document.getElementById('boot')?.remove();
createRoot(document.getElementById('root')!).render(
  <AppStateContext.Provider value={state}>
    <MemoryRouter initialEntries={['/']}>
      <div className="app">
        <Suspense fallback={<div>loading</div>}>
          <Routes><Route path="*" element={<S />} /></Routes>
        </Suspense>
        <BottomNav />
      </div>
    </MemoryRouter>
  </AppStateContext.Provider>,
);
