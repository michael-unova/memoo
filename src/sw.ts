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
registerRoute(
  ({ url }) => url.hostname === 'firebasestorage.googleapis.com' || url.hostname.endsWith('.firebasestorage.app'),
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
    };
  } catch {
    return { title: 'Memoo', body: event.data.text() };
  }
}

self.addEventListener('push', (event: PushEvent) => {
  const d = readPush(event);
  const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body: d.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    tag: d.tag,
    renotify: !!d.tag,
    data: { link: d.link ?? '/' },
    requireInteraction: d.urgent === '1',
    vibrate: d.urgent === '1' ? [200, 100, 200, 100, 400] : [120],
  };
  event.waitUntil(self.registration.showNotification(d.title ?? 'Memoo', options));
});

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();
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
