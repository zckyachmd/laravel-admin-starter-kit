import { expect, test, type WebSocketRoute } from '@playwright/test';

for (const enabled of [false, true]) {
  test(`notification panel preserves REST and ${enabled ? 'counts three separate arrivals while closed and reconnects safely' : 'does not connect when realtime is disabled'}`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Use the disposable cross-app fixture.');
    await page.route('**/api/v1/auth/capabilities', async (route) => {
      const response = await route.fetch();
      const payload = await response.json();
      await route.fulfill({ response, json: { data: { ...payload.data, inbox_realtime: enabled ? { key: 'test', path: '/realtime' } : null } } });
    });
    let reads = 0;
    let unread = 0;
    await page.route('**/api/v1/notifications', (route) => {
      reads++;
      return route.fulfill({ json: { data: Array.from({ length: unread }, (_, index) => ({
        id: `inbox-event-${index}`, type: 'portal_access_request_submitted',
        created_at: '2026-12-15T15:00:00Z', read_at: null,
      })), meta: { unread_count: unread } } });
    });
    const sockets: WebSocketRoute[] = [];
    let subscribedChannel = '';
    let subscriptions = 0;
    await page.route('**/api/v1/notifications/broadcast-auth', async (route) => {
      const body = route.request().postDataJSON();
      expect(route.request().method()).toBe('POST');
      expect(body.channel_name).toMatch(/^private-portal\.inbox\.\d+$/);
      await route.fulfill({ json: { auth: 'test:signature' } });
    });
    await page.routeWebSocket(/\/realtime\/app\/test\?/, (socket) => {
      sockets.push(socket);
      socket.onMessage((message) => {
        const event = JSON.parse(String(message));
        if (event.event !== 'pusher:subscribe') return;
        subscriptions++;
        subscribedChannel = event.data.channel;
        socket.send(JSON.stringify({ event: 'pusher_internal:subscription_succeeded', channel: subscribedChannel, data: '{}' }));
      });
      socket.send(JSON.stringify({ event: 'pusher:connection_established', data: JSON.stringify({ socket_id: `${sockets.length}.1`, activity_timeout: 120 }) }));
    });
    await page.goto('/login?lang=en');
    await page.locator('[name=identifier]').fill('browser-fixture@example.test');
    await page.locator('[name=password]').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const bell = page.getByRole('button', { name: 'Notifications', exact: true });
    await expect(bell).toBeVisible();
    await expect(bell).toHaveAccessibleDescription('0 unread');
    await expect(bell.locator('.portal-notification-badge')).toHaveCount(0);
    if (!enabled) {
      expect(sockets).toHaveLength(0);
      unread = 1;
      await bell.click();
      await expect(bell).toHaveAccessibleDescription('1 unread');
      return;
    }

    await expect.poll(() => subscriptions).toBe(1);
    await expect.poll(() => reads).toBe(2);
    await expect(bell).toHaveAttribute('aria-expanded', 'false');
    const change = JSON.stringify({ event: 'inbox.changed', channel: subscribedChannel, data: '{}' });
    for (const round of [1, 2, 3]) {
      const before = reads;
      unread = round;
      sockets[0]!.send(change);
      sockets[0]!.send(change);
      await expect(bell.locator('.portal-notification-badge')).toHaveText(String(round));
      await expect(bell).toHaveAttribute('aria-expanded', 'false');
      expect(reads).toBe(before + 1);
    }

    await bell.click();
    const inbox = page.getByRole('group', { name: 'Notifications', exact: true });
    await expect(inbox).toBeVisible();
    await inbox.getByRole('tab', { name: 'Unread 3', exact: true }).click();
    await expect(inbox.getByRole('tabpanel', { name: 'Unread 3' }).getByRole('listitem')).toHaveCount(3);
    await expect(inbox.getByText('3 unread', { exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(inbox).toBeHidden();
    expect(reads).toBe(5);
    expect(sockets).toHaveLength(1);

    unread = 4;
    await sockets[0]!.close({ code: 4201 });
    await expect.poll(() => subscriptions, { timeout: 10000 }).toBe(2);
    await expect(bell).toHaveAccessibleDescription('4 unread');
    expect(reads).toBe(6);
    await page.getByRole('button', { name: 'Account menu', exact: true }).click();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.getByRole('alertdialog', { name: 'Sign out of Portal?' }).getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(bell).toHaveCount(0);
  });
}

test('unread count recovers before the panel opens when the Portal regains focus', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  let reads = 0;
  let unread = 0;
  await page.route('**/api/v1/notifications', async (route) => {
    reads++;
    await route.fulfill({ json: { data: [], meta: { unread_count: unread } } });
  });
  await page.goto('/login?lang=en');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const bell = page.getByRole('button', { name: 'Notifications', exact: true });
  await expect(bell).toHaveAccessibleDescription('0 unread');
  const beforeResume = reads;
  unread = 3;
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect(bell.locator('.portal-notification-badge')).toHaveText('3');
  await expect(bell).toHaveAttribute('aria-expanded', 'false');
  expect(reads).toBe(beforeResume + 1);
});
