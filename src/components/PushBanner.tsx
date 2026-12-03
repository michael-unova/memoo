import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';
import { useApp, useMe } from '../AppContext';
import { enablePush, pushState, type PushState } from '../data/push';
import { errorText } from '../data/util';

const DISMISS_KEY = 'memoo.pushBanner.dismissed';

export function usePushState(): [PushState | null, () => void] {
  const [state, setState] = useState<PushState | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    pushState().then(setState).catch(() => setState('unsupported'));
  }, [tick]);
  return [state, () => setTick((t) => t + 1)];
}

export function PushBanner() {
  const me = useMe();
  const { toast } = useApp();
  const [state, refresh] = usePushState();
  const [hidden, setHidden] = useState(() => localStorage.getItem(DISMISS_KEY) === '1');
  const [busy, setBusy] = useState(false);

  if (hidden || !state || state === 'on' || state === 'unsupported' || state === 'blocked') return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, '1');
    setHidden(true);
  };

  if (state === 'needs-install') {
    return (
      <div className="banner">
        <span className="grow">Add Memoo to your Home Screen to get notifications.</span>
        <Link className="btn btn-primary" to="/install">
          How
        </Link>
        <button className="icon-btn plain" style={{ color: '#A9AEBB', width: 32 }} aria-label="Hide" onClick={dismiss}>
          <Icon name="close" size={16} />
        </button>
      </div>
    );
  }

  return (
    <div className="banner">
      <span className="grow">Never miss an urgent post or a message.</span>
      <button
        className="btn btn-primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await enablePush(me.uid);
            toast('Notifications are on');
          } catch (e) {
            toast(errorText(e));
          } finally {
            setBusy(false);
            refresh();
          }
        }}
      >
        Turn on
      </button>
      <button className="icon-btn plain" style={{ color: '#A9AEBB', width: 32 }} aria-label="Hide" onClick={dismiss}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
