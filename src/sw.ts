/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Single-page app: every navigation serves index.html from the cache, so Memoo opens offline.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/__\//] }));

// Photos and voice notes from Firebase Storage: cache on first view.
// Videos are left to the browser: they stream in parts (Range requests) and only live 24 hours.
const isVideo = (url: URL, request: Request) => request.headers.has('range') || request.destination === 'video' || /\.(mp4|webm|mov|m4v|3gp)$/i.test(decodeURIComponent(url.pathname));
registerRoute(
  ({ url, request }) => (url.hostname === 'firebasestorage.googleapis.com' || url.hostname.endsWith('.firebasestorage.app')) && !isVideo(url, request),
  new CacheFirst({
    cacheName: 'memoo-media',
    plugins: [new ExpirationPlugin({ maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true })],
  }),
);

registerRoute(
  ({ url }) => url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com',
  new CacheFirst({ cacheName: 'memoo-fonts', plugins: [new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 })] }),
);

interface PushData {
  title?: string;
  body?: string;
  link?: string;
  tag?: string;
  urgent?: string;
  rid?: string;
  actionUrl?: string;
}

function readPush(event: PushEvent): PushData {
  if (!event.data) return {};
  try {
    const raw = event.data.json() as Record<string, unknown>;
    const data = (raw.data ?? raw) as Record<string, unknown>;
    const n = (raw.notification ?? {}) as Record<string, unknown>;
    return {
      title: String(data.title ?? n.title ?? 'Memoo'),
      body: String(data.body ?? n.body ?? ''),
      link: String(data.link ?? '/'),
      tag: data.tag ? String(data.tag) : undefined,
      urgent: data.urgent ? String(data.urgent) : '0',
      rid: data.rid ? String(data.rid) : undefined,
      actionUrl: data.actionUrl ? String(data.actionUrl) : undefined,
    };
  } catch {
    return { title: 'Memoo', body: event.data.text() };
  }
}

self.addEventListener('push', (event: PushEvent) => {
  const d = readPush(event);
  const options: NotificationOptions & { renotify?: boolean; vibrate?: number[]; actions?: { action: string; title: string }[] } = {
    body: d.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    tag: d.tag,
    renotify: !!d.tag,
    data: { link: d.link ?? '/', actionUrl: d.actionUrl ?? null },
    requireInteraction: d.urgent === '1',
    vibrate: d.urgent === '1' ? [200, 100, 200, 100, 400] : [120],
  };
  // Reminders: Done, Snooze 10 min and Tomorrow right on the notification.
  if (d.rid && d.actionUrl) {
    options.actions = [
      { action: 'done', title: 'Done' },
      { action: 'snooze', title: 'Snooze 10 min' },
      { action: 'tomorrow', title: 'Tomorrow' },
    ];
    options.requireInteraction = true;
  }
  event.waitUntil(self.registration.showNotification(d.title ?? 'Memoo', options));
});

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();
  const actionUrl = (event.notification.data as { actionUrl?: string | null } | null)?.actionUrl;
  if (actionUrl && ['done', 'snooze', 'tomorrow'].includes(event.action)) {
    event.waitUntil(fetch(`${actionUrl}&a=${event.action}`, { method: 'POST', mode: 'no-cors', keepalive: true }).catch(() => undefined));
    return;
  }
  const link = String((event.notification.data as { link?: string } | null)?.link ?? '/');
  const target = new URL(link.startsWith('/') ? link : '/', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of all) {
        if (new URL(c.url).origin === self.location.origin) {
          await (c as WindowClient).focus();
          c.postMessage({ type: 'open', link });
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
