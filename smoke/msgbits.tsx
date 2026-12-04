import { useState } from 'react';
import { MessageActions, QuoteBlock, ReactionChips, SwipeRow } from '../src/components/MessageBits';
import { DialogProvider } from '../src/components/Dialog';
import type { Message } from '../src/data/types';

const base: Message = { id: 'm1', senderId: 'fanja', kind: 'text', text: 'Who is on shift tomorrow at 13:00?', image: null, voice: null, createdAt: Date.now(), pending: false, replyTo: null, reactions: { me: 'love', toky: 'love', hery: 'haha' }, deleted: false, hiddenFor: [], story: null };

export function MsgBitsSmoke() {
  const [log, setLog] = useState('');
  const [acting, setActing] = useState<Message | null>(null);
  const mine: Message = { ...base, id: 'm2', senderId: 'me', text: 'Me! 13:00 to 22:00', replyTo: { id: 'm1', senderId: 'fanja', kind: 'text', text: base.text }, reactions: {} };
  return (
    <DialogProvider>
      <div className="chat app">
        <div className="chat-scroll">
          <div className="msg theirs gap">
            <SwipeRow mine={false} onReply={() => setLog('reply m1')} onHold={() => setActing(base)}>
              <div className="bubble">{base.text}</div>
              <ReactionChips reactions={base.reactions} me="me" onToggle={(k) => setLog(`toggle ${k}`)} />
            </SwipeRow>
          </div>
          <div className="msg mine gap">
            <SwipeRow mine onReply={() => setLog('reply m2')} onHold={() => setActing(mine)}>
              <div className="bubble">
                <QuoteBlock quote={mine.replyTo!} name="Fanja" onClick={() => setLog('jump')} dark />
                {mine.text}
              </div>
            </SwipeRow>
          </div>
          <div className="msg theirs gap">
            <div className="bubble deleted">This message was deleted</div>
          </div>
          <div className="system-msg" id="log">{log}</div>
        </div>
        <div className="composer-reply">
          <QuoteBlock quote={mine.replyTo!} name="Replying to Fanja" onClose={() => setLog('close')} />
        </div>
        <MessageActions message={acting} me="me" onClose={() => setActing(null)} onReact={(k) => setLog(`react ${k}`)} onReply={() => setLog('reply')} onCopy={() => undefined} onDeleteForEveryone={() => setLog('del all')} onDeleteForMe={() => setLog('del me')} />
      </div>
    </DialogProvider>
  );
}
