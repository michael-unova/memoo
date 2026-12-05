import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { auth, keepStorage } from './firebase';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { hasPlugin } from './lib/native';
import { watchMember, watchMembers } from './data/users';
import { watchMyConversations, markDelivered } from './data/chat';
import { startPresence } from './data/presence';
import { disablePush, refreshPush } from './data/push';
import { watchNotifications, type Note } from './data/notifications';
import { unreadCount } from './lib/status';
import { NO_CHAMPIONS, watchChampions, type Champions } from './data/champions';
import type { Conversation, Member } from './data/types';

interface AppState {
  user: User | null;
  authReady: boolean;
  me: Member | null;
  profileReady: boolean;
  members: Member[];
  memberById: (uid: string) => Member | undefined;
  conversations: Conversation[];
  unreadChats: number;
  /** All new messages across chats, for the Chats badge. */
  unreadMessages: number;
  notes: Note[];
  unreadNotes: number;
  /** This week's game champions (their badges show everywhere). */
  champions: Champions;
  toast: (text: string) => void;
  logout: () => Promise<void>;
}

const Ctx = createContext<AppState | null>(null);
/** Exposed for the local smoke test page only. */
export const AppStateContext = Ctx;
export type { AppState };

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [me, setMe] = useState<Member | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [champions, setChampions] = useState<Champions>(NO_CHAMPIONS);
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUser(u);
        setAuthReady(true);
        if (u) keepStorage();
        if (!u) {
          setMe(null);
          setProfileReady(true);
        } else {
          setProfileReady(false);
        }
      }),
    [],
  );

  useEffect(() => {
    if (!user) return;
    return watchMember(
      user.uid,
      (m) => {
        setMe(m);
        setProfileReady(true);
      },
      () => setProfileReady(true),
    );
  }, [user]);

  const active = !!me && me.status === 'active';

  useEffect(() => {
    if (!active) return;
    return watchMembers(setMembers);
  }, [active]);

  useEffect(() => {
    if (!active || !user) return;
    const stop = startPresence(user.uid);
    refreshPush(user.uid).catch(() => undefined);
    return stop;
  }, [active, user]);

  useEffect(() => {
    if (!active || !user) return;
    return watchMyConversations(user.uid, setConversations);
  }, [active, user]);

  useEffect(() => {
    if (!active || !user) return;
    return watchNotifications(user.uid, setNotes, () => setNotes([]));
  }, [active, user]);

  useEffect(() => {
    if (!active) return;
    return watchChampions(setChampions);
  }, [active]);

  // Delivered: as soon as this device receives a newer message, tell the sender.
  useEffect(() => {
    if (!user) return;
    for (const c of conversations) {
      const last = c.lastMessage;
      if (!last || last.at == null || last.senderId === user.uid) continue;
      const mine = c.delivered[user.uid];
      if (mine == null || mine < last.at) markDelivered(c.id, user.uid).catch(() => undefined);
    }
  }, [conversations, user]);

  const byId = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const memberById = useCallback((uid: string) => (me && uid === me.uid ? me : byId.get(uid)), [byId, me]);

  const [unreadChats, unreadMessages] = useMemo(() => {
    if (!user) return [0, 0];
    const counts = conversations.map((c) => unreadCount(c, user.uid)).filter((n) => n > 0);
    return [counts.length, counts.reduce((a, b) => a + b, 0)];
  }, [conversations, user]);

  const unreadNotes = useMemo(() => notes.filter((n) => !n.read).length, [notes]);

  const toast = useCallback((text: string) => {
    setToastText(text);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastText(null), 3200);
  }, []);

  const logout = useCallback(async () => {
    if (user) await disablePush(user.uid).catch(() => undefined);
    try {
      sessionStorage.setItem('memoo.bye', me?.preferredName ?? '');
    } catch {
      // private mode: the goodbye screen is optional
    }
    await signOut(auth);
    if (hasPlugin('FirebaseAuthentication')) await FirebaseAuthentication.signOut().catch(() => undefined);
  }, [user, me]);

  const value: AppState = {
    user,
    authReady,
    me,
    profileReady,
    members,
    memberById,
    conversations,
    unreadChats,
    unreadMessages,
    notes,
    unreadNotes,
    champions,
    toast,
    logout,
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      {toastText && (
        <div className="toast" role="status">
          {toastText}
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}

/** The signed-in, active member. Only use inside screens guarded by the router. */
export function useMe(): Member {
  const { me } = useApp();
  if (!me) throw new Error('Not signed in');
  return me;
}
