/* global self, URL */
// Online-only notification worker. All Portal HTML and APIs keep using the network.
const scope = new URL(self.registration.scope);
const landing = new URL('dashboard', scope).href;
const trustedTargets = new Set(['dashboard', 'users'].map((page) => new URL(page, scope).pathname));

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

  event.waitUntil(self.registration.showNotification(plainText(payload?.title, 70, 'Laravel Portal'), {
    body: plainText(payload?.body, 160, 'Open Portal to review your updates.'),
    icon: '/portal-assets/pwa/portal-icon-192.png',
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
