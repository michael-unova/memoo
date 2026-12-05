import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { useTaskToggle } from './SpaceBits';
import { watchEvents } from '../data/calendar';
import { CHAMP_GAMES, CHAMP_TITLE, congratulate } from '../data/champions';
import { watchReminders, watchTasks, type Reminder, type Task } from '../data/space';
import { errorText } from '../data/util';
import { weekKey } from '../lib/games';
import { isoOf } from '../lib/money';
import { minutesOf, untilText } from '../lib/space';
import type { CalendarEvent } from '../data/types';

function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

/** "Today" on the Feed: my shift, today's tasks and my next reminder. */
export function TodayCard() {
  const me = useMe();
  const now = useNow();
  const today = isoOf(new Date(now));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const toggle = useTaskToggle();
  useEffect(() => watchEvents(me.uid, true, today, today, setEvents, () => setEvents([])), [me.uid, today]);
  useEffect(() => watchTasks(me.uid, setTasks, () => setTasks([])), [me.uid]);
  useEffect(() => watchReminders(me.uid, setReminders, () => setReminders([])), [me.uid]);

  const shift = events.find((e) => e.kind === 'shift' || e.kind === 'off' || e.kind === 'leave');
  const due = useMemo(() => tasks.filter((t) => !t.done && t.due && t.due <= today).sort((a, b) => `${a.due}${a.time ?? '99'}`.localeCompare(`${b.due}${b.time ?? '99'}`)), [tasks, today]);
  const next = reminders.find((r) => r.at > now && isoOf(new Date(r.at)) === today && r.kind !== 'shift' && r.kind !== 'evening');

  let shiftLine: { title: string; sub: string } | null = null;
  if (shift?.kind === 'shift' && shift.start) {
    const d = new Date(now);
    const mins = d.getHours() * 60 + d.getMinutes();
    const s = minutesOf(shift.start);
    let e = minutesOf(shift.end || shift.start);
    if (e <= s) e += 1440;
    const sub = mins < s ? `Starts in ${untilText((s - mins) * 60000)}` : mins < e ? `On shift now · ends at ${shift.end}` : 'Shift done. Well done!';
    shiftLine = { title: `${shift.title || 'Shift'} ${shift.start} to ${shift.end}`, sub };
  } else if (shift?.kind === 'off') shiftLine = { title: 'Day off', sub: 'Enjoy your day!' };
  else if (shift?.kind === 'leave') shiftLine = { title: 'On leave', sub: 'Rest well' };

  const label = new Date(now).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

  if (!shiftLine && due.length === 0 && !next) {
    return (
      <Link to="/space" className="today-empty">
        <Icon name="check" size={18} />
        <span className="grow">Plan your day: notes, to-do and reminders in My space</span>
        <Icon name="chevron" size={16} />
      </Link>
    );
  }

  return (
    <section className="today-card" aria-label="Today">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <b className="today-title">Today, {label}</b>
        <Link to="/space" className="today-link">
          My space ›
        </Link>
      </div>
      {shiftLine && (
        <Link to="/me" className="today-shift">
          <span className="today-icon">
            <Icon name="clock" size={18} />
          </span>
          <span className="grow" style={{ minWidth: 0 }}>
            <b className="ellipsis" style={{ display: 'block', fontSize: 14 }}>
              {shiftLine.title}
            </b>
            <span style={{ fontSize: 12, color: '#B9BDC8' }}>{shiftLine.sub}</span>
          </span>
        </Link>
      )}
      {due.slice(0, 3).map((t) => (
        <div key={t.id} className="today-task">
          <button className="today-check" onClick={() => toggle(t)} aria-label={`Mark ${t.title} as done`} />
          <Link to="/space?tab=todo" className="grow ellipsis" style={{ color: 'inherit', textDecoration: 'none' }}>
            {t.title}
            {t.due && t.due < today ? <span style={{ color: '#F7A77F', fontSize: 12 }}> · overdue</span> : t.time ? <span style={{ color: '#B9BDC8', fontSize: 12 }}> · {t.time}</span> : null}
          </Link>
        </div>
      ))}
      {due.length > 3 && (
        <Link to="/space?tab=todo" className="today-more">
          +{due.length - 3} more
        </Link>
      )}
      {next && (
        <Link to="/space?tab=reminders" className="today-rem">
          <Icon name="bell" size={15} /> {new Date(next.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} {next.text}
        </Link>
      )}
    </section>
  );
}

const HIDE_KEY = 'memoo.champsHidden';

/** "This week's champions" on the Feed, during the week the badges are worn. */
export function ChampionsCard() {
  const me = useMe();
  const { champions, memberById, toast } = useApp();
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const list = CHAMP_GAMES.filter((g) => champions.winners[g]);
  if (!list.length || champions.showWeek !== weekKey() || hidden === champions.week) return null;
  const done = champions.congrats.includes(me.uid);
  const others = champions.congrats.filter((u) => u !== me.uid);
  const iWon = list.some((g) => champions.winners[g]!.uid === me.uid);
  const congratsText = others.length === 0 ? (done ? 'You congratulated them' : 'Be the first to congratulate') : `${others.slice(0, 2).map((u) => memberById(u)?.preferredName ?? 'Someone').join(', ')}${others.length > 2 ? ` and ${others.length - 2} others` : ''} congratulated`;
  return (
    <section className="champs-card" aria-label="This week's champions">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="champs-label">THIS WEEK'S CHAMPIONS</span>
        <button
          className="icon-btn plain sm"
          style={{ color: '#B9BDC8' }}
          aria-label="Hide"
          onClick={() => {
            setHidden(champions.week);
            try {
              localStorage.setItem(HIDE_KEY, champions.week);
            } catch {
              // fine
            }
          }}
        >
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="champs-row">
        {list.map((g) => {
          const w = champions.winners[g]!;
          return (
            <Link key={g} to={`/u/${w.uid}`} className="champ">
              <Avatar member={memberById(w.uid)} size={36} />
              <span style={{ minWidth: 0 }}>
                <b className="ellipsis" style={{ display: 'block', fontSize: 14 }}>
                  {w.uid === me.uid ? 'You' : memberById(w.uid)?.preferredName ?? 'Player'}
                </b>
                <span style={{ fontSize: 11, color: '#B9BDC8' }}>
                  {CHAMP_TITLE[g].game} · {w.points} pts
                </span>
              </span>
            </Link>
          );
        })}
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {!iWon && (
          <button className="btn congrats-btn" disabled={done} onClick={() => congratulate(me.uid).catch((e) => toast(errorText(e)))}>
            {done ? 'Congratulated' : 'Congratulate'}
          </button>
        )}
        <span className="small" style={{ color: '#B9BDC8' }}>
          {iWon ? `${others.length} ${others.length === 1 ? 'person' : 'people'} congratulated you` : congratsText}
        </span>
      </div>
    </section>
  );
}

