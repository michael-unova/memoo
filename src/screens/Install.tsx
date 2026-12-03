import { useEffect, useState } from 'react';
import { useApp, useMe } from '../AppContext';
import { Icon } from '../components/Icon';
import { BackButton } from '../components/ui';
import { enablePush, isIos, isStandalone } from '../data/push';
import { errorText } from '../data/util';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
  });
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <div className="row" style={{ alignItems: 'flex-start' }}>
      <span className="icon-btn" style={{ width: 30, height: 30, background: 'var(--ink)', color: '#fff', fontWeight: 700, fontSize: 14 }}>{n}</span>
      <div className="grow" style={{ paddingTop: 4 }}>
        {children}
      </div>
    </div>
  );
}

export function Install() {
  const me = useMe();
  const { toast } = useApp();
  const ios = isIos();
  const installed = isStandalone();
  const [canPrompt, setCanPrompt] = useState(!!deferred);

  useEffect(() => {
    const on = () => setCanPrompt(true);
    window.addEventListener('beforeinstallprompt', on);
    return () => window.removeEventListener('beforeinstallprompt', on);
  }, []);

  return (
    <main className="screen no-nav">
      <header className="topbar">
        <BackButton />
        <h1>Install Memoo</h1>
      </header>
      <div className="pad stack">
        {installed ? (
          <div className="card stack">
            <strong>Memoo is installed on this phone.</strong>
            <span className="small muted">Turn on notifications so you never miss an urgent post or a message.</span>
            <button
              className="btn btn-primary btn-block"
              onClick={async () => {
                try {
                  await enablePush(me.uid);
                  toast('Notifications are on');
                } catch (e) {
                  toast(errorText(e));
                }
              }}
            >
              <Icon name="bell" size={18} /> Turn on notifications
            </button>
          </div>
        ) : ios ? (
          <div className="card stack" style={{ gap: 16 }}>
            <strong style={{ fontFamily: 'var(--display)', fontSize: 19 }}>On iPhone</strong>
            <Step n={1}>
              Open Memoo in <b>Safari</b>.
            </Step>
            <Step n={2}>
              Tap the <b>Share</b> button <Icon name="share" size={16} style={{ verticalAlign: '-3px' }} /> at the bottom of the screen.
            </Step>
            <Step n={3}>
              Choose <b>Add to Home Screen</b>, then <b>Add</b>.
            </Step>
            <Step n={4}>
              Open Memoo from your Home Screen and tap <b>Turn on notifications</b>.
            </Step>
            <span className="small muted">iPhone only sends notifications to apps added to the Home Screen (iOS 16.4 or newer).</span>
          </div>
        ) : (
          <div className="card stack" style={{ gap: 16 }}>
            <strong style={{ fontFamily: 'var(--display)', fontSize: 19 }}>On Android</strong>
            {canPrompt ? (
              <button
                className="btn btn-primary btn-lg btn-block"
                onClick={async () => {
                  if (!deferred) return;
                  await deferred.prompt();
                  const choice = await deferred.userChoice;
                  if (choice.outcome === 'accepted') toast('Memoo is being installed');
                  deferred = null;
                  setCanPrompt(false);
                }}
              >
                Install Memoo
              </button>
            ) : (
              <>
                <Step n={1}>
                  Open Memoo in <b>Chrome</b>.
                </Step>
                <Step n={2}>
                  Tap the menu <b>⋮</b> at the top right.
                </Step>
                <Step n={3}>
                  Choose <b>Install app</b> or <b>Add to Home screen</b>.
                </Step>
              </>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
