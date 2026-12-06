import { useEffect, useMemo, useState } from 'react';
import { useApp, useMe } from '../AppContext';
import { watchPostReactions, type Reactor } from '../data/posts';
import { reactionEmoji, reactionLabel, reactionWord, topReactions, type ReactionKind } from '../lib/catalog';
import { shortTime } from '../lib/time';
import { Avatar } from './Avatar';
import { Pop, useHoldReact } from './ReactionBar';
import { Sheet } from './ui';

interface Props {
  postId: string;
  mine: ReactionKind | null;
  counts: Partial<Record<ReactionKind, number>>;
  onReact: (k: ReactionKind | null) => void;
}

/** Tap to like (or remove your reaction). Press and hold, slide to an emoji, let go. */
export function ReactionButton({ postId, mine, counts, onReact }: Props) {
  const [who, setWho] = useState(false);
  const hold = useHoldReact({
    mine,
    onTap: () => onReact(mine ? null : 'like'),
    onPick: (k) => onReact(k),
  });

  const total = Object.values(counts).reduce((a, b) => (a ?? 0) + (b ?? 0), 0) ?? 0;
  const top = topReactions(counts);
  const shown = mine ?? 'like';

  return (
    <div className="row" style={{ position: 'relative', justifyContent: 'space-between' }} data-noswipe>
      <button
        type="button"
        className={`reaction${mine ? ' on' : ''}`}
        {...hold.trigger}
        style={{ ...hold.trigger.style, display: 'inline-flex', alignItems: 'center', gap: 6 }}
        aria-label={mine ? `Your reaction: ${reactionLabel(mine)}. Tap to remove, hold to change` : 'Like. Hold for more reactions'}
      >
        <Pop value={mine}>
          <span style={{ fontSize: 18, lineHeight: 1 }}>{reactionEmoji(shown)}</span>
        </Pop>
        {mine ? reactionWord(mine) : 'Like'}
      </button>
      <button
        type="button"
        className="reaction"
        style={{ background: 'transparent', padding: '0 6px' }}
        onClick={(e) => (total > 0 ? setWho(true) : hold.openAt(e.currentTarget, false))}
        aria-label={total > 0 ? `See who reacted (${total})` : 'Choose a reaction'}
      >
        <span style={{ letterSpacing: -3, fontSize: 15 }}>{top.map((k) => reactionEmoji(k)).join('')}</span>
        <span style={{ marginLeft: top.length ? 6 : 0 }}>{total > 0 ? total : 'React'}</span>
      </button>
      {hold.layer}
      <WhoReacted postId={postId} open={who} onClose={() => setWho(false)} />
    </div>
  );
}

/** Everyone who reacted, with a tab for each emoji. */
export function WhoReacted({ postId, open, onClose }: { postId: string; open: boolean; onClose: () => void }) {
  const me = useMe();
  const { memberById } = useApp();
  const [list, setList] = useState<Reactor[] | null>(null);
  const [tab, setTab] = useState<string>('all');
  useEffect(() => (open ? watchPostReactions(postId, setList) : undefined), [open, postId]);
  useEffect(() => {
    if (open) setTab('all');
  }, [open]);
  const tabs = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of list ?? []) m.set(r.kind, (m.get(r.kind) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [list]);
  const shown = (list ?? []).filter((r) => tab === 'all' || r.kind === tab);
  return (
    <Sheet open={open} onClose={onClose} title="Reactions">
      <div className="stack" style={{ gap: 10 }}>
        <div className="rx-tabs" role="tablist" aria-label="Filter by reaction">
          <button role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>
            All {list?.length ?? ''}
          </button>
          {tabs.map(([k, n]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)} aria-label={`${reactionLabel(k)}: ${n}`}>
              <span style={{ fontSize: 17 }}>{reactionEmoji(k)}</span> {n}
            </button>
          ))}
        </div>
        <div className="list" style={{ background: 'var(--sand-2)' }}>
          {list === null && <div className="empty">Loading…</div>}
          {list && shown.length === 0 && <div className="empty">Nobody yet.</div>}
          {shown.map((r) => {
            const m = memberById(r.uid);
            return (
              <div key={r.uid} className="list-item">
                <span style={{ position: 'relative', display: 'inline-flex' }}>
                  <Avatar member={m} size={40} badge={false} />
                  <span className="rx-corner" aria-hidden="true">
                    {reactionEmoji(r.kind)}
                  </span>
                </span>
                <span className="grow title">{r.uid === me.uid ? 'You' : m?.preferredName ?? 'Former member'}</span>
                <span className="small muted">{shortTime(r.at)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </Sheet>
  );
}
