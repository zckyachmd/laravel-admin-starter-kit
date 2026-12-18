import { fixtureId } from '../support/fixture-id';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

const workerSource = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');

type PushEventFixture = {
  data?: { json(): unknown };
  notification: { close(): void; data?: { url: string } };
  waitUntil(operation: Promise<unknown>): void;
};

function harness(scope: string) {
  const events = new Map<string, (event: PushEventFixture) => void>();
  const registration = { scope, showNotification: vi.fn().mockResolvedValue(undefined) };
  const clients = {
    matchAll: vi.fn().mockResolvedValue([]),
    openWindow: vi.fn().mockResolvedValue(undefined),
  };

  runInNewContext(workerSource, {
    URL,
    self: { registration, clients, addEventListener: (name: string, receive: (event: PushEventFixture) => void) => events.set(name, receive) },
  });
  const close = vi.fn();
  async function dispatch(name: string, event: Partial<PushEventFixture> = {}) {
    const work: Promise<unknown>[] = [];
    events.get(name)?.({ notification: { close }, waitUntil: (operation) => work.push(operation), ...event });
    await Promise.all(work);
  }
  return { registration, clients, dispatch, close, events };
}

it.each(['https://example.test/', 'https://example.test/portal/'])('handles only push and click in %s', async (scope) => {
  const worker = harness(scope);
  expect([...worker.events.keys()]).toEqual(expect.arrayContaining(['push', 'notificationclick']));

  await worker.dispatch('push', { data: { json: () => ({ title: 'A new request', body: 'Open Portal.', url: new URL('access-requests?unused=1#details', scope).href }) } });
  expect(worker.registration.showNotification).toHaveBeenCalledWith('A new request', {
    body: 'Open Portal.', icon: '/portal-assets/icons/icon-192.png', data: { url: new URL('access-requests', scope).href },
  });

  await worker.dispatch('push', { data: { json: () => { throw new Error('invalid json'); } } });
  expect(worker.registration.showNotification).toHaveBeenLastCalledWith('Notification', expect.objectContaining({
    body: 'Open the app to review your updates.',
    data: { url: new URL('dashboard', scope).href },
  }));

  const focus = vi.fn().mockResolvedValue(undefined);
  worker.clients.matchAll.mockResolvedValue([{ url: new URL('access-requests', scope).href, focus }]);
  await worker.dispatch('notificationclick', { notification: { close: worker.close, data: { url: 'access-requests' } } });
  expect(worker.close).toHaveBeenCalledOnce();
  expect(focus).toHaveBeenCalledOnce();
  expect(worker.clients.openWindow).not.toHaveBeenCalled();
});

it.each([
  'https://external.test/portal/users',
  '//external.test/portal/users',
  'javascript:alert(1)',
  '/users',
  '/portal/../users',
  '/portal/reset-password',
  `/portal/users/${fixtureId(1)}`,
  'https://someone@example.test/portal/users',
])('does not navigate to an unsafe notification target: %s', async (url) => {
  const worker = harness('https://example.test/portal/');
  await worker.dispatch('notificationclick', { notification: { close: worker.close, data: { url } } });
  expect(worker.clients.openWindow).toHaveBeenCalledWith('https://example.test/portal/dashboard');
});
