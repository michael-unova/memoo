import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';

registerSW({ immediate: true });

// Notification taps open the right screen even when the app is already open.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
    const data = e.data as { type?: string; link?: string } | null;
    if (data?.type === 'open' && data.link && data.link.startsWith('/') && window.location.pathname !== data.link) {
      window.history.pushState({}, '', data.link);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
