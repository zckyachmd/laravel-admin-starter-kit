import { fixtureId } from '../support/fixture-id';
import { expect, test, type WebSocketRoute } from '../cross-app-test';

for (const enabled of [false, true]) {
  test(`notification panel preserves REST and ${enabled ? 'counts three separate arrivals while closed and reconnects safely' : 'does not connect when realtime is disabled'}`, async ({ page }) => {
    if (!enabled) await page.clock.install();
    await page.addInitScript(() => {
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        if (this.matches('.portal-notification-badge')) {
          const root = document.documentElement;
          root.dataset.bellMotions = String(Number(root.dataset.bellMotions ?? 0) + 1);
        }
        return animate.call(this, frames, options);
      };
    });
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Use the disposable cross-app fixture.');
    await page.route('**/api/v1/auth/capabilities', async (route) => {
      const response = await route.fetch();
      const payload = await response.json();
      await route.fulfill({ response, json: { data: { ...payload.data, realtime: enabled ? { key: 'fixture_realtime_01', path: '/realtime' } : null } } });
    });
    let reads = 0;
    let unreadReads = 0;
    let unread = 0;
    await page.route(/\/api\/v1\/(?:teams\/\d+\/)?notifications(?:\?.*)?$/, (route) => {
      if (new URL(route.request().url()).searchParams.get('filter') === 'unread') unreadReads++;
      else reads++;
      return route.fulfill({ json: { data: Array.from({ length: unread }, (_, index) => ({
        id: `018f0000-0000-7000-8000-00000000000${unread - index}`, type: 'portal_access_request_submitted',
        created_at: '2026-12-15T15:00:00Z', read_at: null,
      })), meta: { unread_count: unread, next_cursor: null } } });
    });
    const presentationClaims: string[][] = [];
    const presentationAcks: string[][] = [];
    const installationIds = new Set<string>();
    await page.route(/\/api\/v1\/(?:teams\/\d+\/)?notifications\/presentation$/, (route) => {
      const body = route.request().postDataJSON() as { notification_ids: string[]; installation_id: string; receipt?: string };
      expect(body.installation_id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
      installationIds.add(body.installation_id);
      const ids = body.notification_ids;
      if (body.receipt) {
        expect(body.receipt).toBe('b'.repeat(64));
        presentationAcks.push(ids);
        return route.fulfill({ json: { data: ids } });
      }
      presentationClaims.push(ids);
      return route.fulfill({ json: { data: ids, receipt: 'b'.repeat(64) } });
    });
    const sockets: WebSocketRoute[] = [];
    let subscribedChannel = '';
    let subscriptions = 0;
    let acceptResubscribe = () => {};
    await page.route(/\/api\/v1\/(?:teams\/\d+\/)?notifications\/broadcast-auth$/, async (route) => {
      const body = route.request().postDataJSON();
      expect(route.request().method()).toBe('POST');
      expect(body.channel_name).toMatch(/^private-portal\.inbox\.\d+(?:\.team\.\d+)?$/);
      await route.fulfill({ json: { auth: 'test:signature' } });
    });
    await page.routeWebSocket(/\/realtime\/app\/fixture_realtime_01\?/, (socket) => {
      sockets.push(socket);
      socket.onMessage((message) => {
        const event = JSON.parse(String(message));
        if (event.event !== 'pusher:subscribe') return;
        subscriptions++;
        subscribedChannel = event.data.channel;
        const confirmSubscription = () => socket.send(JSON.stringify({
          event: 'pusher_internal:subscription_succeeded', channel: subscribedChannel, data: '{}',
        }));
        if (subscriptions === 1) confirmSubscription();
        else acceptResubscribe = confirmSubscription;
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
    const service = page.getByRole('contentinfo').locator('.portal-service-status');
    if (!enabled) {
      await expect(service).toHaveAttribute('data-service-status', 'connected');
      await expect(service).not.toContainText('WebSocket');
      expect(sockets).toHaveLength(0);
      unread = 1;
      await bell.click();
      await expect(bell).toHaveAccessibleDescription('1 unread');
      const afterOpening = reads;
      await page.clock.fastForward(6500);
      expect(reads).toBe(afterOpening);
      return;
    }

    await expect.poll(() => subscriptions).toBe(1);
    await expect.poll(() => reads).toBe(2);
    await expect(service).toHaveAttribute('data-service-status', 'connected');
    await expect(service).toContainText('App: Online · WebSocket: Connected');
    await expect(bell).toHaveAttribute('aria-expanded', 'false');
    const change = JSON.stringify({ event: 'inbox.changed', channel: subscribedChannel, data: '{}' });
    const arrivals = page.locator('[data-sonner-toast]').getByText('New Portal access request', { exact: true });
    await expect(arrivals).toHaveCount(0);
    const root = page.locator('html');
    await expect(root).not.toHaveAttribute('data-bell-motions', /.+/);
    for (const round of [1, 2, 3]) {
      const before = reads;
      if (round === 3) await page.emulateMedia({ reducedMotion: 'reduce' });
      unread = round;
      sockets[0]!.send(change);
      sockets[0]!.send(change);
      await expect(bell.locator('.portal-notification-badge')).toHaveText(String(round));
      await expect(bell).toHaveAttribute('aria-expanded', 'false');
      expect(reads).toBe(before + 1);
      await expect.poll(() => presentationClaims.length).toBe(round);
      expect(presentationClaims.at(-1)).toEqual([`018f0000-0000-7000-8000-00000000000${round}`]);
      expect(installationIds.size).toBe(1);
      await expect(arrivals).toHaveCount(round);
      await expect.poll(() => presentationAcks.length).toBe(round);
      await expect(root).toHaveAttribute('data-bell-motions', String(Math.min(round, 2)));
      if (round === 1) {
        const card = page.locator('[data-sonner-toast]').filter({ hasText: 'New Portal access request' });
        await expect(card).toHaveCSS('border-top-left-radius', '12px');
        const iconSlot = card.locator('[data-icon]');
        const glyph = iconSlot.locator('.lucide-bell');
        await expect(glyph).toBeVisible();
        const offset = await iconSlot.evaluate((slot) => {
          const icon = slot.querySelector('svg')!.getBoundingClientRect();
          const frame = slot.getBoundingClientRect();
          return Math.max(Math.abs(frame.x + (frame.width - icon.width) / 2 - icon.x),
            Math.abs(frame.y + (frame.height - icon.height) / 2 - icon.y));
        });
        expect(offset).toBeLessThan(1);
        await expect(card.getByRole('button', { name: 'View', exact: true })).toBeVisible();
        await expect(card.getByRole('button', { name: 'Dismiss message' })).toHaveCSS('opacity', '0');
        await card.hover();
        const close = card.getByRole('button', { name: 'Dismiss message' });
        await expect(close).toHaveCSS('opacity', '1');
        await expect(close).toHaveCSS('border-top-left-radius', '50%');
        const frame = (await card.boundingBox())!;
        const overlay = (await close.boundingBox())!;
        expect(overlay.y).toBeLessThan(frame.y);
        expect(overlay.x + overlay.width).toBeGreaterThan(frame.x + frame.width);
        const timer = () => card.locator('[data-content]').evaluate((element) => {
          const { animationDuration, animationPlayState } = getComputedStyle(element, '::after');
          return { animationDuration, animationPlayState };
        });
        await expect.poll(timer).toEqual({ animationDuration: '5s', animationPlayState: 'paused' });
        await page.mouse.move(0, 0);
        await expect.poll(timer).toEqual({ animationDuration: '5s', animationPlayState: 'running' });
      }
    }

    const desktopViewport = page.viewportSize()!;
    const toaster = page.locator('[data-sonner-toaster]');
    await expect(toaster).toHaveAttribute('data-x-position', 'right');
    await expect(toaster).toHaveAttribute('data-y-position', 'bottom');
    await expect(toaster).toHaveCSS('right', '20px');
    await expect(toaster).toHaveCSS('bottom', '54px');

    const safeBottom = await page.addStyleTag({ content: ':root { --portal-safe-bottom: 34px !important; }' });
    for (const width of [320, 390, 600]) {
      await page.setViewportSize({ width, height: 650 });
      await expect(toaster).toHaveAttribute('data-x-position', 'center');
      await expect(toaster).toHaveAttribute('data-y-position', 'bottom');
      await expect(toaster).toHaveCSS('bottom', '50px');
      const topbar = (await page.locator('.portal-topbar').boundingBox())!;
      const frame = (await toaster.boundingBox())!;
      expect(frame.y).toBeGreaterThan(topbar.y + topbar.height);
      expect(frame.width).toBeLessThanOrEqual(352);
      expect(frame.x).toBeGreaterThanOrEqual(14);
      expect(frame.x + frame.width).toBeLessThanOrEqual(width - 14);
      expect(frame.x + frame.width / 2).toBeCloseTo(width / 2, 0);
      await expect(arrivals).toHaveCount(3);
    }
    await safeBottom.evaluate((node) => node.parentNode?.removeChild(node));
    await page.setViewportSize(desktopViewport);
    await expect(toaster).toHaveAttribute('data-x-position', 'right');
    await expect(toaster).toHaveAttribute('data-y-position', 'bottom');

    // A hidden tab updates the bell but must not claim a foreground alert.
    await page.evaluate(() => Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }));
    unread = 4;
    sockets[0]!.send(change);
    await expect(bell.locator('.portal-notification-badge')).toHaveText('4');
    expect(presentationClaims).toHaveLength(3);
    await page.evaluate(() => Reflect.deleteProperty(document, 'visibilityState'));

    await bell.click();
    const inbox = page.getByRole('group', { name: 'Notifications', exact: true });
    await expect(inbox).toBeVisible();
    await inbox.getByRole('tab', { name: 'Unread 4', exact: true }).click();
    await expect(inbox.getByRole('tabpanel', { name: 'Unread 4' }).getByRole('listitem')).toHaveCount(4);
    await expect(inbox.getByText('3 unread', { exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(inbox).toBeHidden();
    expect(reads).toBe(6);
    expect(unreadReads).toBe(1);
    expect(sockets).toHaveLength(1);

    unread = 6;
    await sockets[0]!.close({ code: 4201 });
    await expect.poll(() => subscriptions, { timeout: 10000 }).toBe(2);
    await expect(service).toHaveAttribute('data-service-status', 'degraded');
    await expect(service).toContainText('App: Online · WebSocket: Unavailable');
    acceptResubscribe();
    await expect(service).toHaveAttribute('data-service-status', 'connected');
    await expect(bell).toHaveAccessibleDescription('6 unread');
    expect(reads).toBe(7);
    const summary = page.locator('[data-sonner-toast]').filter({ hasText: '2 new notifications' });
    const bodyLink = summary.getByRole('link', { name: '2 new notifications' });
    await expect(bodyLink).toBeVisible();
    await expect(summary.getByRole('button', { name: 'View', exact: true })).toHaveCount(0);
    await bodyLink.press('Enter');
    await expect(page).toHaveURL(/\/access-requests(?:\?lang=en)?$/);
    await expect(summary).toBeHidden();
    await expect(page.getByRole('heading', { level: 1, name: 'Access requests' })).toBeVisible();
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
  await page.route(/\/api\/v1\/(?:teams\/\d+\/)?notifications$/, async (route) => {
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

for (const status of [401, 403]) {
  test(`mark-read ${status} discards the feed even when the next GET fails`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Use the disposable cross-app fixture.');
    let networkLost = false;
    let rejectedReads = 0;
    let allowNewFeed = false;
    let marks = 0;
    await page.route(/\/api\/v1\/(?:teams\/\d+\/)?notifications$/, (route) => {
      if (networkLost && !allowNewFeed) {
        rejectedReads++;
        return route.abort('failed');
      }
      return route.fulfill({ json: { data: [{
        id: allowNewFeed ? 'new-fixture' : 'unread-fixture', type: 'portal_access_request_submitted',
        created_at: '2026-12-15T15:00:00Z', read_at: null,
      }], meta: { unread_count: 1 } } });
    });
    await page.route(/\/api\/v1\/(?:teams\/\d+\/)?notifications\/unread-fixture\/read$/, (route) => {
      expect(route.request().method()).toBe('PATCH');
      marks++;
      networkLost = true;
      return route.fulfill({ status, json: { message: 'Access not available' } });
    });
    await page.goto('/login?lang=en');
    await page.locator('[name=identifier]').fill('browser-fixture@example.test');
    await page.locator('[name=password]').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const bell = page.getByRole('button', { name: 'Notifications', exact: true });
    const badge = bell.locator('.portal-notification-badge');
    await expect(badge).toHaveText('1');
    await bell.click();
    const inbox = page.getByRole('group', { name: 'Notifications', exact: true });
    await inbox.getByRole('link', { name: /New Portal access request/ }).click();
    await expect.poll(() => marks).toBe(1);
    await expect(badge).toHaveCount(0);

    await bell.click();
    await expect.poll(() => rejectedReads).toBeGreaterThan(0);
    await expect(inbox.getByText('Notifications are not available for this account.')).toBeVisible();
    await expect(inbox.getByRole('link', { name: /New Portal access request/ })).toHaveCount(0);
    await expect(inbox.getByRole('region', { name: 'Device notifications' })).toHaveCount(0);
    await expect(badge).toHaveCount(0);

    // Only a successful authorized GET can repopulate the feed.
    allowNewFeed = true;
    await page.keyboard.press('Escape');
    await bell.click();
    await expect(inbox.getByRole('link', { name: /New Portal access request/ })).toBeVisible();
    await expect(badge).toHaveText('1');
  });
}

for (const scopeLost of [false, true]) {
  test(`a team mark-read 404 checks the collection and ${scopeLost ? 'clears data only on confirmed scope loss' : 'keeps the authorized inbox'}`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Use the disposable cross-app fixture.');
    let marked = false;
    const collection = /\/api\/v1\/teams\/11\/notifications$/;
    await page.route('**/api/v1/auth/session', async (route) => {
      const response = await route.fetch();
      if (!response.ok()) return route.fulfill({ response });
      const payload = await response.json();
      return route.fulfill({ response, json: { ...payload, data: { ...payload.data,
        active_team_id: fixtureId(11), active_team_name: 'Design', teams: [{ id: fixtureId(11), name: 'Design' }],
      } } });
    });
    await page.route(collection, (route) => {
      if (marked && scopeLost) return route.fulfill({ status: 404 });
      const notice = (id: string) => ({ id, type: 'portal_access_request_submitted',
        created_at: '2026-12-15T15:00:00Z', read_at: null });
      return route.fulfill({ json: { data: marked ? [notice('retained-fixture')] : [notice('stale-fixture'), notice('retained-fixture')],
        meta: { unread_count: marked ? 1 : 2 } } });
    });
    await page.route(`**/api/v1/teams/${fixtureId(11)}/notifications/stale-fixture/read`, (route) => {
      expect(route.request().method()).toBe('PATCH');
      marked = true;
      return route.fulfill({ status: 404 });
    });

    await page.goto('/login?lang=en');
    await page.locator('[name=identifier]').fill('browser-fixture@example.test');
    await page.locator('[name=password]').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const bell = page.getByRole('button', { name: 'Notifications', exact: true });
    const badge = bell.locator('.portal-notification-badge');
    await expect(badge).toHaveText('2');
    await bell.click();
    const inbox = page.getByRole('group', { name: 'Notifications', exact: true });
    const notification = inbox.getByRole('link', { name: /New Portal access request/ });
    const checked = page.waitForResponse((response) => marked && collection.test(response.url()));
    await notification.first().click();
    expect((await checked).status()).toBe(scopeLost ? 404 : 200);
    if (scopeLost) await expect(badge).toHaveCount(0);
    else await expect(badge).toHaveText('1');
    await expect(bell).toBeVisible();
    await bell.click();
    await expect(notification).toHaveCount(scopeLost ? 0 : 1);
    await expect(inbox.getByText('Notifications are not available for this account.')).toHaveCount(scopeLost ? 1 : 0);
  });
}

test('a team inbox continuation returning 404 removes the loaded feed and badge', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    return route.fulfill({ response, json: { ...payload, data: { ...payload.data,
      active_team_id: fixtureId(11), active_team_name: 'Design', teams: [{ id: fixtureId(11), name: 'Design' }],
    } } });
  });
  let scopeLost = false;
  await page.route(/\/api\/v1\/teams\/11\/notifications(?:\?.*)?$/, (route) => {
    if (new URL(route.request().url()).searchParams.has('cursor')) scopeLost = true;
    if (scopeLost) return route.fulfill({ status: 404 });
    return route.fulfill({ json: { data: [{
      id: 'old-team-notice', type: 'portal_access_request_submitted',
      created_at: '2026-12-15T15:00:00Z', read_at: null,
    }], meta: { unread_count: 1, next_cursor: 'old-team-tail' } } });
  });
  await page.goto('/login?lang=en');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const bell = page.getByRole('button', { name: 'Notifications', exact: true });
  const badge = bell.locator('.portal-notification-badge');
  await expect(badge).toHaveText('1');
  await bell.click();
  const inbox = page.getByRole('group', { name: 'Notifications', exact: true });
  const item = inbox.getByRole('link', { name: /New Portal access request/ });
  await expect(item).toBeVisible();
  await inbox.getByRole('button', { name: /Load more/ }).click();
  await expect(inbox.getByText('Notifications are not available for this account.')).toBeVisible();
  await expect(item).toHaveCount(0);
  await expect(badge).toHaveCount(0);
  await expect(bell).toBeVisible();
});
