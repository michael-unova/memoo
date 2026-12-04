import { App } from '@capacitor/app';
import { FirebaseMessaging } from '@capacitor-firebase/messaging';
import { hasPlugin, isNativeApp } from '../lib/native';

const OVERLAYS = '.sheet-backdrop, .photo-editor, .lightbox, .dialog-backdrop';

/**
 * Android app wiring: the back button closes what is open, goes back, or leaves the app;
 * tapping a notification opens the right screen.
 */
export function startNativeApp(navigate: (path: string) => void, toast: (text: string) => void): () => void {
  if (!isNativeApp) return () => undefined;
  const handles: Promise<{ remove: () => Promise<void> }>[] = [];

  if (hasPlugin('App')) {
    handles.push(
      App.addListener('backButton', ({ canGoBack }) => {
        if (document.querySelector(OVERLAYS)) {
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          return;
        }
        if (canGoBack && window.history.length > 1 && window.location.pathname !== '/') window.history.back();
        else void App.minimizeApp();
      }),
    );
  }

  if (hasPlugin('FirebaseMessaging')) {
    handles.push(
      FirebaseMessaging.addListener('notificationActionPerformed', (e) => {
        const link = (e.notification.data as { link?: string } | undefined)?.link;
        if (link && link.startsWith('/')) navigate(link);
      }),
    );
    handles.push(
      FirebaseMessaging.addListener('notificationReceived', (e) => {
        // While Memoo is open, Android does not show the notification: show it in the app instead.
        const n = e.notification;
        const title = n.title ?? (n.data as { title?: string } | undefined)?.title;
        const body = n.body ?? (n.data as { body?: string } | undefined)?.body;
        if (title || body) toast([title, body].filter(Boolean).join(': '));
      }),
    );
  }

  return () => {
    handles.forEach((h) => h.then((x) => x.remove()).catch(() => undefined));
  };
}
