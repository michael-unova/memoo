import { releaseStaleLocks } from './lib/scrollLock';
import { startNativeApp } from './data/nativeApp';
import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AppProvider, useApp } from './AppContext';
import { BottomNav } from './components/BottomNav';
import { hideBootSplash } from './components/BootSplash';
import { DialogProvider } from './components/Dialog';
import { SwipeTabs } from './components/SwipeTabs';
import { BadgeEarned } from './components/Badges';
import { SpaceSync } from './components/SpaceSync';
import { Spinner } from './components/ui';
import { configMissing } from './firebase';
import { Feed } from './screens/Feed';
import { SignIn } from './screens/SignIn';
import { Welcome } from './screens/Welcome';

const PostDetail = lazy(() => import('./screens/PostDetail').then((m) => ({ default: m.PostDetail })));
const Chats = lazy(() => import('./screens/Chats').then((m) => ({ default: m.Chats })));
const ChatRoom = lazy(() => import('./screens/ChatRoom').then((m) => ({ default: m.ChatRoom })));
const GroupInfo = lazy(() => import('./screens/GroupInfo').then((m) => ({ default: m.GroupInfo })));
const Profile = lazy(() => import('./screens/Profile').then((m) => ({ default: m.Profile })));
const EditProfile = lazy(() => import('./screens/EditProfile').then((m) => ({ default: m.EditProfile })));
const Humeur = lazy(() => import('./screens/Humeur').then((m) => ({ default: m.Humeur })));
const About = lazy(() => import('./screens/About').then((m) => ({ default: m.About })));
const Install = lazy(() => import('./screens/Install').then((m) => ({ default: m.Install })));
const Admin = lazy(() => import('./screens/Admin').then((m) => ({ default: m.Admin })));
const Albums = lazy(() => import('./screens/Albums').then((m) => ({ default: m.Albums })));
const AlbumDetail = lazy(() => import('./screens/Albums').then((m) => ({ default: m.AlbumDetail })));
const Ideas = lazy(() => import('./screens/Ideas').then((m) => ({ default: m.Ideas })));
const IdeaDetail = lazy(() => import('./screens/Ideas').then((m) => ({ default: m.IdeaDetail })));
const Games = lazy(() => import('./screens/Games').then((m) => ({ default: m.Games })));
const GameRoom = lazy(() => import('./screens/GameRoom').then((m) => ({ default: m.GameRoom })));
const Search = lazy(() => import('./screens/Search').then((m) => ({ default: m.Search })));
const Notifications = lazy(() => import('./screens/Notifications').then((m) => ({ default: m.Notifications })));
const StoryViewer = lazy(() => import('./screens/StoryViewer').then((m) => ({ default: m.StoryViewer })));
const Champions = lazy(() => import('./screens/Champions').then((m) => ({ default: m.Champions })));
const FanoronaLearn = lazy(() => import('./screens/FanoronaLocal').then((m) => ({ default: m.FanoronaLearn })));
const FanoronaPractice = lazy(() => import('./screens/FanoronaLocal').then((m) => ({ default: m.FanoronaPractice })));
const MySpace = lazy(() => import('./screens/MySpace').then((m) => ({ default: m.MySpace })));
const NoteEditor = lazy(() => import('./screens/NoteEditor').then((m) => ({ default: m.NoteEditor })));
const MoneyCharts = lazy(() => import('./screens/MoneyScreens').then((m) => ({ default: m.MoneyCharts })));
const MoneyCategories = lazy(() => import('./screens/MoneyScreens').then((m) => ({ default: m.MoneyCategories })));
const MoneyRecurring = lazy(() => import('./screens/MoneyScreens').then((m) => ({ default: m.MoneyRecurring })));
const MoneyGoal = lazy(() => import('./screens/MoneyScreens').then((m) => ({ default: m.MoneyGoal })));
const TripDetail = lazy(() => import('./screens/Trips').then((m) => ({ default: m.TripDetail })));
const SecretScreen = lazy(() => import('./screens/Secret').then((m) => ({ default: m.SecretScreen })));
const SecretChat = lazy(() => import('./screens/Secret').then((m) => ({ default: m.SecretChat })));
const ClockToday = lazy(() => import('./screens/Clock').then((m) => ({ default: m.ClockToday })));
const ClockCamera = lazy(() => import('./screens/Clock').then((m) => ({ default: m.ClockCamera })));
const ClockAlbum = lazy(() => import('./screens/Clock').then((m) => ({ default: m.ClockAlbum })));
const TripPaid = lazy(() => import('./screens/Trips').then((m) => ({ default: m.TripPaid })));

const NAV_ROUTES = [/^\/$/, /^\/chats$/, /^\/albums(\/[^/]+)?$/, /^\/games$/, /^\/ideas(\/[^/]+)?$/, /^\/humeur$/, /^\/me$/, /^\/u\/[^/]+$/, /^\/post\/[^/]+$/, /^\/admin$/, /^\/search$/, /^\/notifications$/, /^\/space$/, /^\/games\/champions$/];

function Removed() {
  const { logout, me } = useApp();
  const paused = me?.status === 'suspended';
  return (
    <main className="splash">
      <div className="center">
        <h1 style={{ margin: 0, fontFamily: 'var(--display)' }}>{paused ? 'Your access is paused' : 'You no longer have access'}</h1>
        <p style={{ color: '#A9AEBB', margin: 0 }}>
          {paused ? 'An admin suspended this account for now. Everything is kept. Talk to your team lead or admin to get access back.' : 'An admin removed this account from Memoo. Talk to your team if this is a mistake.'}
        </p>
      </div>
      <button className="btn btn-lg btn-block" style={{ background: '#FFFDF9', color: '#1B1F2A', maxWidth: 420 }} onClick={logout}>
        Sign out
      </button>
    </main>
  );
}

function Shell() {
  const { user, authReady, me, profileReady, toast } = useApp();
  const loc = useLocation();
  const navigate = useNavigate();

  // Android app: back button and notification taps.
  useEffect(() => startNativeApp(navigate, toast), [navigate, toast]);

  // If the page was left frozen by an overlay that closed while changing screens, free it.
  useEffect(() => {
    const t = setTimeout(releaseStaleLocks, 400);
    const onVisible = () => document.visibilityState === 'visible' && releaseStaleLocks();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loc.pathname]);
  const ready = authReady && (!user || profileReady);

  useEffect(() => {
    if (ready) hideBootSplash();
  }, [ready]);

  if (!ready) return <div className="splash" aria-hidden="true" />;
  if (!user) return <SignIn />;
  if (!me) return <Welcome />;
  if (me.status !== 'active') return <Removed />;

  const showNav = NAV_ROUTES.some((r) => r.test(loc.pathname));

  return (
    <div className="app">
      <SwipeTabs>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={<Feed />} />
          <Route path="/post/:id" element={<PostDetail />} />
          <Route path="/chats" element={<Chats />} />
          <Route path="/chats/:id" element={<ChatRoom />} />
          <Route path="/chats/:id/info" element={<GroupInfo />} />
          <Route path="/me" element={<Profile />} />
          <Route path="/me/edit" element={<EditProfile />} />
          <Route path="/u/:uid" element={<Profile />} />
          <Route path="/humeur" element={<Humeur />} />
          <Route path="/about" element={<About />} />
          <Route path="/install" element={<Install />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/albums" element={<Albums />} />
          <Route path="/albums/:id" element={<AlbumDetail />} />
          <Route path="/ideas" element={<Ideas />} />
          <Route path="/ideas/:id" element={<IdeaDetail />} />
          <Route path="/games" element={<Games />} />
          <Route path="/games/champions" element={<Champions />} />
          <Route path="/games/fanorona/learn" element={<FanoronaLearn />} />
          <Route path="/games/fanorona/practice" element={<FanoronaPractice />} />
          <Route path="/games/:id" element={<GameRoom />} />
          <Route path="/space" element={<MySpace />} />
          <Route path="/space/note/:id" element={<NoteEditor />} />
          <Route path="/space/charts" element={<MoneyCharts />} />
          <Route path="/space/categories" element={<MoneyCategories />} />
          <Route path="/space/recurring" element={<MoneyRecurring />} />
          <Route path="/space/goal" element={<MoneyGoal />} />
          <Route path="/trips/:id" element={<TripDetail />} />
          <Route path="/trips/:id/paid" element={<TripPaid />} />
          <Route path="/secret/:id" element={<SecretScreen />} />
          <Route path="/secret/:id/chat/:mode" element={<SecretChat />} />
          <Route path="/clock" element={<ClockToday />} />
          <Route path="/clock/camera" element={<ClockCamera />} />
          <Route path="/clock/album/:uid" element={<ClockAlbum />} />
          <Route path="/stories/:uid" element={<StoryViewer />} />
          <Route path="/search" element={<Search />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      </SwipeTabs>
      {showNav && <BottomNav />}
      <BadgeEarned />
      <SpaceSync />
    </div>
  );
}

function SetupNeeded() {
  return (
    <main className="splash">
      <div className="center">
        <h1 style={{ margin: 0, fontFamily: 'var(--display)' }}>Memoo is not configured yet</h1>
        <p style={{ color: '#A9AEBB', margin: 0 }}>Missing Firebase settings: {configMissing.join(', ')}. Add them as environment variables and rebuild.</p>
      </div>
    </main>
  );
}

export default function App() {
  useEffect(() => {
    if (configMissing.length > 0) hideBootSplash();
  }, []);
  if (configMissing.length > 0) return <SetupNeeded />;
  return (
    <BrowserRouter>
      <AppProvider>
        <DialogProvider>
          <Shell />
        </DialogProvider>
      </AppProvider>
    </BrowserRouter>
  );
}
