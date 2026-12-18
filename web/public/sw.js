/* global self, URL, caches, fetch, Response */
// Only known navigations get a network-failure fallback. Push is independent.
const scope = new URL(self.registration.scope);
const landing = new URL('dashboard', scope).href;
const trustedTargets = new Set(['dashboard', 'users', 'access-requests'].map((page) => new URL(page, scope).pathname));

const knownPages = new Set([
  'login', 'register', 'forgot-password', 'reset-password', 'accept-team-invitation',
  'dashboard', 'users', 'roles', 'teams', 'access-requests', 'activity', 'audit-trail', 'settings', 'diagnostics', 'help', 'account',
]);
const offlineUrl = new URL('offline.html', scope).href;
const cachePrefix = `starter-offline:${scope.pathname}:`;
const logoCacheSuffix = ''; // Replaced by Vite for deployments with a custom logo.
const cacheName = cachePrefix + '6' + logoCacheSuffix;
const offlineMarker = '<meta name="starter-offline" content="public-v3">';
const oldOfflineMarkers = ['public-v2', 'public-v1'].map((version) => `<meta name="starter-offline" content="${version}">`);
const fallbackHeaders = {
  'Content-Type': 'text/html; charset=UTF-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'sha256-orVLP1U0khiWFGq2MIKQmwDr3F8H8V0NF9GxPw9wWzg=' 'sha256-edI4InSzyJusCP3cJBURf8bDvtntzYmkdDoMz8uemCA=' 'sha256-ZiB/hyXJtQoFjC7frj7AJST9hucCMwu0GI7r1gwZh4g='; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow, nosnippet, noimageindex',
};
let warming;

function warmOfflinePage() {
  warming ??= (async () => {
    const cache = await caches.open(cacheName);
    if (await cache.match(offlineUrl)) return true;
    const response = await fetch(offlineUrl, { credentials: 'omit', redirect: 'error', cache: 'no-store' });
    if (response.status !== 200 || !response.headers.get('Content-Type')?.startsWith('text/html')) return;
    const html = await response.text();
    // An unexpected HTML gateway page is not our fixed public fallback.
    if (!html.includes(offlineMarker)) return;
    await cache.put(offlineUrl, new Response(html, { headers: fallbackHeaders }));
    return true;
  })().catch(() => {}).finally(() => { warming = undefined; });
  return warming;
}

self.addEventListener('install', (event) => {
  event.waitUntil(warmOfflinePage().then(() => self.skipWaiting()));
});

async function previousOfflineCaches() {
  const keys = await caches.keys();
  return keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName).reverse();
}

async function cleanPreviousOfflineCaches() {
  // Keep the last public snapshot if an update came from a partial release.
  try {
    if (await (await caches.open(cacheName)).match(offlineUrl)) {
      await Promise.all((await previousOfflineCaches()).map((key) => caches.delete(key)));
    }
  } catch { /* Offline storage may be unavailable. */ }
}

async function readPublicOfflinePage() {
  const current = await (await caches.open(cacheName)).match(offlineUrl);
  if (current) return current.text();
  for (const key of await previousOfflineCaches()) {
    const previous = await (await caches.open(key)).match(offlineUrl);
    const html = await previous?.text();
    if (html && (html.includes(offlineMarker) || oldOfflineMarkers.some((marker) => html.includes(marker)))) return html;
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(cleanPreviousOfflineCaches().then(() => self.clients.claim()));
});

self.addEventListener('message', (event) => {
  if (event.data === 'warm-offline-page') {
    event.waitUntil(warmOfflinePage().then((ready) => ready ? cleanPreviousOfflineCaches() : undefined));
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate' || request.destination !== 'document') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const relative = url.pathname.slice(scope.pathname.length);
  const page = relative.replace(/\/$/, '');
  const isUserDetail = /^users\/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(page);
  const isTeamDetail = /^teams\/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?:\/(?:access-requests|activity|audit-trail|invitations))?$/.test(page);
  if (relative !== '' && !knownPages.has(page) && !isUserDetail && !isTeamDetail) return;

  event.respondWith((async () => {
    try {
      return await fetch(request);
    } catch (error) {
      const fallback = await readPublicOfflinePage();
      if (!fallback) throw error;
      const language = url.searchParams.get('lang');
      const locale = language === 'en' || language === 'id'
        ? language : /^id(?:-|$)/i.test(self.navigator.language) ? 'id' : 'en';
      const login = new URL('login', scope).pathname;
      const html = fallback
        .replace('<html>', '<html data-offline-fallback="controlled">')
        .replace('<html lang="en">', `<html lang="${locale}" data-offline-fallback="controlled">`)
        .replaceAll('href="./login?', `href="${login}?`)
        .replace('<title>Offline</title>', locale === 'id' ? '<title>Koneksi terputus</title>' : '<title>Offline</title>');
      return new Response(html, { status: 503, headers: fallbackHeaders });
    }
  })());
});

function destination(value) {
  if (typeof value !== 'string' || value.length > 300) return landing;
  try {
    const target = new URL(value, scope);
    if (target.origin === scope.origin && !target.username && !target.password && trustedTargets.has(target.pathname)) {
      return new URL(target.pathname, scope.origin).href;
    }
  } catch { /* Use the Portal landing page for invalid input. */ }
  return landing;
}

function plainText(value, limit, fallback) {
  return typeof value === 'string'
    ? value.replace(/\s+/gu, ' ').trim().slice(0, limit) || fallback
    : fallback;
}

self.addEventListener('push', (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch { /* A payload-free push shows the generic notification. */ }

  event.waitUntil(self.registration.showNotification(plainText(payload?.title, 70, 'Notification'), {
    body: plainText(payload?.body, 160, 'Open the app to review your updates.'),
    icon: '/portal-assets/icons/icon-192.png',
    data: { url: destination(payload?.url) },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = destination(event.notification.data?.url);

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const matching = windows.find((client) => client.url === target);
    if (matching) {
      try {
        await matching.focus();
        return;
      } catch { /* The matching window may have closed. */ }
    }
    await self.clients.openWindow(target);
  })());
});
