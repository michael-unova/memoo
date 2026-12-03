import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { PHOTO_ACCEPT, snapshotFiles } from '../lib/media';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon, Ticks } from '../components/Icon';
import { VoicePlayer } from '../components/Voice';
import { BackButton, Empty, Lightbox, MoodChip, Spinner } from '../components/ui';
import { useRecorder } from '../hooks/useRecorder';
import { MAX_MESSAGE_LENGTH, markRead, sendImage, sendText, sendVoice, watchConversation, watchMessages } from '../data/chat';
import { setTyping, watchPresence, watchTyping, type Presence } from '../data/presence';
import { errorText } from '../data/util';
import { dmPeer } from '../lib/ids';
import { directStatus, seenByMembers } from '../lib/status';
import { clock, dayLabel, duration, sameDay, shortTime } from '../lib/time';
import type { Conversation, Message } from '../data/types';

const PAGE = 40;

export function ChatRoom() {
  const { id = '' } = useParams();
  const me = useMe();
  const { memberById, toast } = useApp();
  const nav = useNavigate();
  const [conv, setConv] = useState<Conversation | null | undefined>(undefined);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [max, setMax] = useState(PAGE);
  const [typing, setTypingUids] = useState<string[]>([]);
  const [presence, setPresence] = useState<Presence | null>(null);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const fileInput = useRef<HTMLInputElement>(null);
  const typingTimer = useRef<number | null>(null);
  const isTyping = useRef(false);
  const lastMarked = useRef(0);
  const recorder = useRecorder(toast);

  useEffect(() => watchConversation(id, setConv, () => setConv(null)), [id]);
  useEffect(
    () =>
      watchMessages(
        id,
        max,
        (list, more) => {
          setMessages(list);
          setHasMore(more);
        },
        () => undefined,
      ),
    [id, max],
  );
  useEffect(() => watchTyping(id, me.uid, setTypingUids), [id, me.uid]);

  const peer = conv?.type === 'dm' ? dmPeer(conv.id, me.uid) : null;
  useEffect(() => (peer ? watchPresence(peer, setPresence) : undefined), [peer]);

  // Read receipts: mark read while the chat is open and visible.
  useEffect(() => {
    if (!conv) return;
    const last = conv.lastMessage?.at ?? 0;
    const mine = conv.reads[me.uid] ?? 0;
    const tryMark = () => {
      if (document.visibilityState !== 'visible') return;
      if (last > mine && lastMarked.current < last) {
        lastMarked.current = last;
        markRead(conv.id, me.uid).catch(() => {
          lastMarked.current = 0;
        });
      }
    };
    tryMark();
    document.addEventListener('visibilitychange', tryMark);
    return () => document.removeEventListener('visibilitychange', tryMark);
  }, [conv, me.uid]);

  // Stop "typing" when leaving.
  useEffect(
    () => () => {
      if (typingTimer.current) window.clearTimeout(typingTimer.current);
      if (isTyping.current) setTyping(id, me.uid, false).catch(() => undefined);
    },
    [id, me.uid],
  );

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, typing.length]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  const onType = (v: string) => {
    setText(v);
    if (!isTyping.current && v.trim()) {
      isTyping.current = true;
      setTyping(id, me.uid, true).catch(() => undefined);
    }
    if (typingTimer.current) window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => {
      isTyping.current = false;
      setTyping(id, me.uid, false).catch(() => undefined);
    }, 3000);
  };

  const stopTyping = useCallback(() => {
    if (typingTimer.current) window.clearTimeout(typingTimer.current);
    if (isTyping.current) {
      isTyping.current = false;
      setTyping(id, me.uid, false).catch(() => undefined);
    }
  }, [id, me.uid]);

  const submitText = () => {
    const v = text.trim();
    if (!v) return;
    setText('');
    stopTyping();
    atBottom.current = true;
    sendText(id, me.uid, v).catch((e) => {
      toast(errorText(e));
      setText(v);
    });
  };

  const pickImage = async (files: File[]) => {
    if (files.length === 0) return;
    const list = files.slice(0, 10);
    atBottom.current = true;
    for (let i = 0; i < list.length; i++) {
      setUploading(list.length > 1 ? `Sending photo ${i + 1} of ${list.length}` : 'Sending photo');
      try {
        await sendImage(id, me.uid, list[i], i === 0 ? text : '');
        if (i === 0) setText('');
      } catch (e) {
        toast(errorText(e));
      }
    }
    setUploading(null);
  };

  const finishVoice = async () => {
    const v = await recorder.stop();
    if (!v) return;
    setUploading('Sending voice note');
    atBottom.current = true;
    try {
      await sendVoice(id, me.uid, v);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setUploading(null);
    }
  };

  if (conv === undefined) return <Spinner />;
  if (conv === null || !conv.members.includes(me.uid)) {
    return (
      <main className="screen no-nav">
        <header className="topbar">
          <BackButton to="/chats" />
          <h1>Chat</h1>
        </header>
        <Empty title="This chat is not available">You may have left it.</Empty>
      </main>
    );
  }

  const peerMember = peer ? memberById(peer) : undefined;
  const title = conv.type === 'group' ? conv.name : peerMember?.preferredName ?? 'Former member';
  const typingNames = typing.map((u) => memberById(u)?.preferredName).filter(Boolean) as string[];

  // Status line only under my latest message.
  const lastMineIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].senderId === me.uid && messages[i].kind !== 'system') return i;
    return -1;
  })();

  const subtitle =
    conv.type === 'group'
      ? `${conv.members.length} members`
      : presence?.online
        ? 'Online'
        : presence?.at
          ? `Last seen ${shortTime(presence.at)}`
          : `@${peerMember?.nickname ?? ''}`;

  return (
    <div className="chat app">
      <header className="topbar paper" style={{ position: 'relative' }}>
        <BackButton to="/chats" />
        <button
          className="row grow"
          style={{ border: 0, background: 'none', padding: 0, textAlign: 'left' }}
          onClick={() => nav(conv.type === 'group' ? `/chats/${id}/info` : `/u/${peer}`)}
          aria-label={conv.type === 'group' ? 'Group info' : `Profile of ${title}`}
        >
          {conv.type === 'group' ? (
            conv.photoURL ? (
              <Avatar name={title} photoURL={conv.photoURL} size={42} />
            ) : (
              <span className="avatar" style={{ width: 42, height: 42, borderRadius: 14, background: 'var(--teal)', color: '#fff' }}>
                <Icon name="users" size={20} />
              </span>
            )
          ) : (
            <Avatar member={peerMember} size={42} showMood online={!!presence?.online} />
          )}
          <span className="grow" style={{ minWidth: 0 }}>
            <span className="ellipsis" style={{ display: 'block', fontFamily: 'var(--display)', fontWeight: 700, fontSize: 17 }}>
              {title}
            </span>
            <span className="small" style={{ color: presence?.online ? 'var(--teal)' : 'var(--muted)' }}>
              {subtitle}
            </span>
          </span>
        </button>
      </header>
      {peerMember && (
        <div style={{ padding: '6px 16px', background: 'var(--paper)', borderBottom: '1px solid var(--line)', display: peerMember.mood ? 'block' : 'none' }}>
          <MoodChip member={peerMember} />
        </div>
      )}

      <div className="chat-scroll" ref={scroller} onScroll={onScroll}>
        {hasMore && (
          <button className="btn btn-ghost" style={{ alignSelf: 'center', height: 36 }} onClick={() => setMax((m) => m + PAGE)}>
            Load earlier messages
          </button>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = m.createdAt != null && (!prev || prev.createdAt == null || !sameDay(new Date(prev.createdAt), new Date(m.createdAt)));
          const mine = m.senderId === me.uid;
          const sender = memberById(m.senderId);
          const firstOfRun = !prev || prev.senderId !== m.senderId || newDay || prev.kind === 'system';
          if (m.kind === 'system') {
            return (
              <Fragment key={m.id}>
                {newDay && m.createdAt && <div className="day-sep">{dayLabel(m.createdAt)}</div>}
                <div className="system-msg">
                  {mine ? 'You' : sender?.preferredName ?? 'Someone'} {m.text}
                </div>
              </Fragment>
            );
          }
          let status: ReactNode = null;
          if (mine && i === lastMineIdx) {
            if (conv.type === 'dm' && peer) {
              const s = directStatus(m.createdAt, m.pending, conv.delivered[peer], conv.reads[peer]);
              status = (
                <span className={`msg-status${s === 'seen' ? ' seen' : ''}`}>
                  {s === 'sending' ? <Icon name="clock" size={12} /> : <Ticks double={s !== 'sent'} />}
                  {s === 'sending' ? 'Sending' : s === 'sent' ? 'Sent' : s === 'delivered' ? 'Delivered' : `Seen ${conv.reads[peer] ? clock(conv.reads[peer]!) : ''}`}
                </span>
              );
            } else {
              const readers = seenByMembers(m.createdAt, me.uid, conv.reads);
              const names = readers.map((u) => memberById(u)?.preferredName).filter(Boolean) as string[];
              status = (
                <span className={`msg-status${readers.length ? ' seen' : ''}`}>
                  {m.pending ? <Icon name="clock" size={12} /> : <Ticks double={readers.length > 0} />}
                  {m.pending ? 'Sending' : readers.length === 0 ? 'Sent' : `Seen by ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}`}
                </span>
              );
            }
          }
          return (
            <Fragment key={m.id}>
              {newDay && m.createdAt && <div className="day-sep">{dayLabel(m.createdAt)}</div>}
              <div className={`msg ${mine ? 'mine' : 'theirs'}${firstOfRun ? ' gap' : ''}`}>
                {!mine && conv.type === 'group' && firstOfRun && (
                  <Link to={`/u/${m.senderId}`} className="sender-name" style={{ color: 'var(--teal-dark)', textDecoration: 'none' }}>
                    {sender?.preferredName ?? 'Former member'}
                  </Link>
                )}
                {m.kind === 'image' && m.image ? (
                  <div className="bubble media">
                    <button style={{ border: 0, padding: 0, background: 'none', display: 'block' }} onClick={() => setPhoto(m.image!.url)} aria-label="Open photo">
                      <img src={m.image.url} alt="" loading="lazy" width={m.image.width} height={m.image.height} style={{ aspectRatio: `${m.image.width} / ${m.image.height}` }} />
                    </button>
                    {m.text && <div className="caption">{m.text}</div>}
                  </div>
                ) : m.kind === 'voice' && m.voice ? (
                  <div className="bubble" style={{ minWidth: 230 }}>
                    <VoicePlayer voice={m.voice} />
                  </div>
                ) : (
                  <div className="bubble">{m.text}</div>
                )}
                <span className="small muted" style={{ padding: '0 4px', fontSize: 10 }}>
                  {m.createdAt ? clock(m.createdAt) : ''}
                </span>
                {status}
              </div>
            </Fragment>
          );
        })}
        {typingNames.length > 0 && (
          <div className="typing" aria-live="polite">
            <span className="dots">
              <span />
              <span />
              <span />
            </span>
            {typingNames.length === 1 ? `${typingNames[0]} is typing` : `${typingNames.slice(0, 2).join(' and ')} are typing`}
          </div>
        )}
        {uploading && <div className="system-msg">{uploading}…</div>}
      </div>

      <div className="composer">
        <input
          ref={fileInput}
          type="file"
          accept={PHOTO_ACCEPT}
          multiple
          hidden
          onChange={async (e) => {
            const input = e.target;
            const list = await snapshotFiles(input.files);
            input.value = '';
            void pickImage(list);
          }}
        />
        {recorder.recording ? (
          <>
            <button className="icon-btn soft" aria-label="Cancel voice note" onClick={recorder.cancel}>
              <Icon name="trash" size={20} />
            </button>
            <div className="recording">
              <span className="rec-dot" />
              {duration(recorder.seconds)}
              <div className="level">
                <div style={{ width: `${Math.round(recorder.level * 100)}%` }} />
              </div>
            </div>
            <button className="icon-btn" style={{ background: 'var(--clay)', color: '#fff' }} aria-label="Send voice note" onClick={finishVoice}>
              <Icon name="send" size={20} />
            </button>
          </>
        ) : (
          <>
            <button className="icon-btn soft" aria-label="Send a photo" onClick={() => fileInput.current?.click()} disabled={!!uploading}>
              <Icon name="image" size={20} />
            </button>
            <label className="sr-only" htmlFor="msg-input">
              Message
            </label>
            <textarea
              id="msg-input"
              rows={1}
              placeholder={`Message ${conv.type === 'group' ? conv.name : title}`}
              value={text}
              maxLength={MAX_MESSAGE_LENGTH}
              onChange={(e) => onType(e.target.value)}
              onBlur={stopTyping}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) {
                  e.preventDefault();
                  submitText();
                }
              }}
            />
            {text.trim() ? (
              <button className="icon-btn" style={{ background: 'var(--teal)', color: '#fff' }} aria-label="Send" onClick={submitText}>
                <Icon name="send" size={20} />
              </button>
            ) : (
              <button className="icon-btn" style={{ background: 'var(--teal)', color: '#fff' }} aria-label="Record a voice note" onClick={() => recorder.start(finishVoice)} disabled={!!uploading}>
                <Icon name="mic" size={20} />
              </button>
            )}
          </>
        )}
      </div>
      <Lightbox src={photo} onClose={() => setPhoto(null)} />
    </div>
  );
}
