import { expect, test, type WebSocketRoute } from '@playwright/test';

for (const enabled of [false, true]) {
  test(`notification panel preserves REST and ${enabled ? 'subscribes only while open' : 'does not connect when realtime is disabled'}`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Use the disposable cross-app fixture.');
    await page.route('**/api/v1/auth/capabilities', async (route) => {
      const response = await route.fetch();
      const payload = await response.json();
      await route.fulfill({ response, json: { data: { ...payload.data, inbox_realtime: enabled ? { key: 'test', path: '/realtime' } : null } } });
    });
    let reads = 0;
    await page.route('**/api/v1/notifications', (route) => {
      reads++;
      return route.fulfill({ json: { data: [], meta: { unread_count: 0 } } });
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
    expect(sockets).toHaveLength(0);
    await bell.click();
    await expect.poll(() => reads).toBe(1);
    await expect(page.getByText('0 unread', { exact: true })).toHaveClass('sr-only');
    if (!enabled) {
      expect(sockets).toHaveLength(0);
      return;
    }

    await expect.poll(() => subscriptions).toBe(1);
    expect(reads).toBe(1);
    const change = JSON.stringify({ event: 'inbox.changed', channel: subscribedChannel, data: '{}' });
    sockets[0]!.send(change);
    sockets[0]!.send(change);
    await expect.poll(() => reads).toBe(2);
    await sockets[0]!.close({ code: 4201 });
    await expect.poll(() => subscriptions, { timeout: 10000 }).toBe(2);
    await expect.poll(() => reads).toBe(3);
    await page.keyboard.press('Escape');
    await expect(page.getByText('0 unread', { exact: true })).toHaveCount(0);
    expect(reads).toBe(3);
  });
}
