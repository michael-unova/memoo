import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { BackButton, MoodChip } from '../components/ui';
import { Icon } from '../components/Icon';
import { NewStorySheet } from '../components/NewStorySheet';
import { setMood } from '../data/users';
import { errorText } from '../data/util';
import { CUSTOM_MOOD, MOODS, MOOD_ORDER, MOOD_TTL_MS, activeMood, moodStyle, type MoodKey } from '../lib/catalog';

export function Humeur() {
  const me = useMe();
  const { members, toast } = useApp();
  const current = activeMood(me.mood);
  const [key, setKey] = useState<MoodKey | null>(current?.key ?? null);
  const [custom, setCustom] = useState(current?.key === 'custom' ? current.text : '');
  const [busy, setBusy] = useState(false);
  const [story, setStory] = useState(false);
  const others = members.filter((m) => m.uid !== me.uid && activeMood(m.mood));

  const save = async () => {
    const k: MoodKey | null = custom.trim() ? 'custom' : key;
    if (!k) return toast('Pick a humeur or write your own');
    setBusy(true);
    try {
      await setMood(me.uid, { key: k, text: k === 'custom' ? custom.trim() : '', expiresAt: Date.now() + MOOD_TTL_MS });
      toast('Humeur set for 24 hours');
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    setBusy(true);
    try {
      await setMood(me.uid, null);
      setKey(null);
      setCustom('');
      toast('Humeur cleared');
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="screen">
      <header className="topbar">
        <BackButton />
        <h1>Humeur</h1>
      </header>

      {others.length > 0 && (
        <>
          <div className="section-label" style={{ margin: '0 20px 8px' }}>
            The team today
          </div>
          <div className="stories">
            {others.map((m) => {
              const s = moodStyle(activeMood(m.mood)!);
              return (
                <Link key={m.uid} to={`/u/${m.uid}`} className="story">
                  <Avatar member={m} size={60} showMood />
                  <span>{m.preferredName}</span>
                  <span style={{ color: s.fg, fontWeight: 600, marginTop: -6 }}>{s.label}</span>
                </Link>
              );
            })}
          </div>
        </>
      )}

      <div className="pad">
        <div className="card stack" style={{ padding: 20, gap: 16 }}>
          <div>
            <strong style={{ fontFamily: 'var(--display)', fontSize: 20 }}>How do you feel today?</strong>
            <div className="small muted">Shown on your profile, in chats and around your photo. It clears after 24 hours.</div>
          </div>
          {current && (
            <div className="row">
              <span className="small muted">Now:</span>
              <MoodChip member={me} />
            </div>
          )}
          <div className="mood-grid" role="radiogroup" aria-label="Humeur">
            {MOOD_ORDER.map((k) => {
              const s = MOODS[k];
              const on = key === k && !custom.trim();
              return (
                <button
                  key={k}
                  role="radio"
                  aria-checked={on}
                  className="mood-btn"
                  style={{ background: s.bg, color: s.fg, borderColor: on ? s.color : 'transparent' }}
                  onClick={() => {
                    setKey(k);
                    setCustom('');
                  }}
                >
                  <span className="dot" style={{ background: s.color }} />
                  {s.label}
                </button>
              );
            })}
          </div>
          <div className="field">
            <label htmlFor="custom-mood">Or write your own</label>
            <input
              id="custom-mood"
              className="input"
              maxLength={40}
              placeholder="Need coffee before 11:00"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              style={custom.trim() ? { borderColor: CUSTOM_MOOD.color } : undefined}
            />
          </div>
          <div className="row">
            <button className="btn btn-primary btn-lg grow" onClick={save} disabled={busy}>
              Set humeur
            </button>
            {current && (
              <button className="btn btn-ghost btn-lg" onClick={clear} disabled={busy}>
                Clear
              </button>
            )}
          </div>
        </div>
        <button className="btn btn-dark btn-lg btn-block" style={{ marginTop: 12 }} onClick={() => setStory(true)}>
          <Icon name="camera" size={20} /> Add a story
        </button>
      </div>
      <NewStorySheet open={story} onClose={() => setStory(false)} />
    </main>
  );
}
