import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { BadgeIcon } from '../components/Badges';
import { Icon } from '../components/Icon';
import { ListSkeleton } from '../components/Loader';
import { BackButton, Segmented } from '../components/ui';
import { CHAMP_GAMES, CHAMP_TITLE, watchWeek, type ChampGame, type WeekRow } from '../data/champions';
import { weekEndsIn, weekKey } from '../lib/games';
import { addDaysIso, untilText } from '../lib/space';
import { parseIso } from '../lib/money';

function Podium({ row, rank, crown }: { row: WeekRow | undefined; rank: number; crown?: boolean }) {
  const me = useMe();
  const { memberById } = useApp();
  const h = rank === 1 ? 84 : rank === 2 ? 60 : 44;
  if (!row) return <span className="podium" style={{ opacity: 0.35 }}><span className="podium-step" style={{ height: h }}>{rank}</span></span>;
  return (
    <span className="podium">
      {crown ? <Icon name="trophy" size={24} style={{ color: '#F59E0B' }} /> : <span style={{ height: 24 }} />}
      <span style={{ borderRadius: '50%', boxShadow: crown ? '0 0 0 3px #FBBF24' : '0 0 0 2px var(--line)', display: 'inline-flex' }}>
        <Avatar member={memberById(row.uid)} size={crown ? 56 : 46} badge={false} />
      </span>
      <b className="ellipsis" style={{ fontSize: 14, maxWidth: '100%' }}>
        {row.uid === me.uid ? 'You' : memberById(row.uid)?.preferredName ?? 'Player'}
      </b>
      <span className="small muted">{row.points} pts</span>
      <span className={`podium-step${crown ? ' gold' : ''}`} style={{ height: h }}>
        {rank}
      </span>
    </span>
  );
}

export function Champions() {
  const me = useMe();
  const { memberById, champions } = useApp();
  const [game, setGame] = useState<ChampGame>('ludo');
  const [rows, setRows] = useState<WeekRow[] | null>(null);
  const week = weekKey();
  useEffect(() => {
    setRows(null);
    return watchWeek(week, game, setRows);
  }, [week, game]);
  const label = (iso: string) => parseIso(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const [a, b, c] = rows ?? [];
  const rest = (rows ?? []).slice(3, 15);
  const myRank = (rows ?? []).findIndex((r) => r.uid === me.uid);

  return (
    <main className="screen">
      <header className="topbar">
        <BackButton to="/games" />
        <h1>Champions</h1>
      </header>
      <div className="pad stack" style={{ gap: 12 }}>
        <Segmented label="Game" small value={game} onChange={setGame} options={CHAMP_GAMES.map((g) => ({ value: g, label: CHAMP_TITLE[g].game }))} />
        <div className="row small" style={{ justifyContent: 'space-between' }}>
          <b>
            This week · {label(week)} to {label(addDaysIso(week, 6))}
          </b>
          <span style={{ color: 'var(--clay)', fontWeight: 700 }}>ends in {untilText(weekEndsIn())}</span>
        </div>
        {rows === null ? (
          <ListSkeleton rows={3} />
        ) : rows.length === 0 ? (
          <div className="card stack" style={{ alignItems: 'center', textAlign: 'center', gap: 8 }}>
            <BadgeIcon kind={game} size={56} />
            <b>Nobody has scored in {CHAMP_TITLE[game].game} this week yet</b>
            <span className="small muted">Win one game and you lead the ranking.</span>
            <Link to="/games" className="btn btn-primary">
              Play now
            </Link>
          </div>
        ) : (
          <>
            <div className="podiums">
              <Podium row={b} rank={2} />
              <Podium row={a} rank={1} crown />
              <Podium row={c} rank={3} />
            </div>
            <div className="stack" style={{ gap: 6 }}>
              {rest.map((r, i) => (
                <div key={r.uid} className={`rank-row${r.uid === me.uid ? ' me' : ''}`}>
                  <span className="rank-n">{i + 4}</span>
                  <Avatar member={memberById(r.uid)} size={32} badge={false} />
                  <b className="grow ellipsis">{r.uid === me.uid ? 'You' : memberById(r.uid)?.preferredName ?? 'Player'}</b>
                  <span className="small muted">
                    {r.wins} win{r.wins === 1 ? '' : 's'}
                  </span>
                  <b style={{ width: 56, textAlign: 'right' }}>{r.points} pts</b>
                </div>
              ))}
            </div>
            {myRank < 0 && <div className="small muted" style={{ textAlign: 'center' }}>You have no points in {CHAMP_TITLE[game].game} this week yet.</div>}
          </>
        )}
        <div className="week-line">
          <BadgeIcon kind={game} size={40} />
          <span className="grow">
            <b>The winner gets the {CHAMP_TITLE[game].title} badge</b>
            <span className="small" style={{ display: 'block', color: '#B9BDC8' }}>
              Win = 3 pts{game === 'ludo' ? ', 2nd place = 1 pt (3 or 4 players)' : game === 'dominoes' ? ' for each winner (both partners in teams)' : ', draw = 1 pt'}. The badge shows next to their name for all of next week.
            </span>
          </span>
        </div>
        {Object.keys(champions.winners).length > 0 && (
          <section className="card stack" style={{ gap: 10 }}>
            <b>Wearing a badge this week</b>
            {CHAMP_GAMES.filter((g) => champions.winners[g]).map((g) => {
              const w = champions.winners[g]!;
              return (
                <Link key={g} to={`/u/${w.uid}`} className="row" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <Avatar member={memberById(w.uid)} size={40} />
                  <span className="grow" style={{ minWidth: 0 }}>
                    <b className="ellipsis" style={{ display: 'block' }}>
                      {w.uid === me.uid ? 'You' : memberById(w.uid)?.preferredName ?? 'Player'}
                    </b>
                    <span className="small muted">
                      {CHAMP_TITLE[g].title} · {w.points} pts last week
                    </span>
                  </span>
                  <BadgeIcon kind={g} size={26} />
                </Link>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
