import { fixtureId } from '../support/fixture-id';
import { expect, test, type Page, type WebSocketRoute } from '../cross-app-test';

const viewer = fixtureId(73);
const realtimeKey = 'fixture_presence_01';
const directoryChannel = 'private-directory.presence';
const time = new Date('2026-12-17T06:00:00Z');
type Beat = { tab_id: string; active: boolean };
type Observation = { state: 'online' | 'idle' | 'offline'; expires_at: string };

async function mockWorkspace(page: Page, options: { enabled?: boolean; socket?: boolean; pendingJoin?: boolean; seen?: Record<number, string | null> } = {}) {
  const beats: Beat[] = [];
  const sockets: WebSocketRoute[] = [];
  let directoryJoins = 0;
  let reads = 0;
  let snapshots = 0;
  let signedIn = true;
  const rows: Array<Observation | undefined> = [
    { state: 'online', expires_at: new Date(+time + 12_000).toISOString() },
    { state: 'idle', expires_at: new Date(+time + 50_000).toISOString() },
    { state: 'offline', expires_at: new Date(+time + 50_000).toISOString() },
    undefined,
  ];
  await page.clock.install({ time });
  await page.addInitScript(() => {
    let visible = 'visible';
    let connected = true;
    Object.defineProperty(document, 'visibilityState', { get: () => visible, configurable: true });
    Object.defineProperty(window.navigator, 'onLine', { get: () => connected, configurable: true });
    window.addEventListener('fixture-hide', () => { visible = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); });
    window.addEventListener('fixture-show', () => { visible = 'visible'; document.dispatchEvent(new Event('visibilitychange')); });
    window.addEventListener('fixture-offline', () => { connected = false; window.dispatchEvent(new Event('offline')); });
  });
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({ json: { data: {
    app_name: 'Starter Kit', portal_prefix: '', password_recovery: 'off', passkey_sign_in: false,
    ...(options.enabled === false ? {} : { directory_presence: true }),
    ...(options.socket === false ? {} : { realtime: { key: realtimeKey, path: '/realtime' } }),
  } } }));
  await page.route('**/api/v1/auth/session', (route) => signedIn ? route.fulfill({ json: {
    data: { id: viewer, name: 'Presence Reviewer', email: 'presence@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }) : route.fulfill({ status: 401, json: {} }));
  await page.route('**/api/v1/auth/logout', (route) => {
    signedIn = false;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/v1/auth/presence', async (route) => {
    expect(route.request().method()).toBe('POST');
    const headers = await route.request().allHeaders();
    expect(headers['x-xsrf-token']).toBeTruthy();
    expect(headers['x-expected-account']).toBe(String(viewer));
    const body = route.request().postDataJSON() as Beat;
    expect(Object.keys(body).sort()).toEqual(['active', 'tab_id']);
    expect(body.tab_id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    beats.push(body);
    await route.fulfill({ status: 204 });
  });
  await page.route('**/api/v1/users/presence/broadcast-auth', async (route) => {
    const headers = await route.request().allHeaders();
    expect(headers['x-xsrf-token']).toBeTruthy();
    expect(headers['x-expected-account']).toBe(String(viewer));
    expect(route.request().postDataJSON().channel_name).toBe(directoryChannel);
    await route.fulfill({ json: { auth: 'fixture:directory' } });
  });
  await page.route('**/api/v1/notifications/broadcast-auth', (route) => route.fulfill({ json: { auth: 'fixture:inbox' } }));
  await page.route(/\/api\/v1\/notifications(?:\?.*)?$/, (route) => route.fulfill({ json: {
    data: [], meta: { unread_count: 0, next_cursor: null },
  } }));
  await page.routeWebSocket(/\/realtime\/app\/fixture_presence_01\?/, (socket) => {
    sockets.push(socket);
    socket.onMessage((raw) => {
      const message = JSON.parse(String(raw));
      if (message.event !== 'pusher:subscribe') return;
      const channel = message.data.channel;
      if (channel === directoryChannel) {
        directoryJoins++;
        if (options.pendingJoin) return;
      }
      socket.send(JSON.stringify({ event: 'pusher_internal:subscription_succeeded', channel, data: '{}' }));
    });
    socket.send(JSON.stringify({ event: 'pusher:connection_established', data: JSON.stringify({ socket_id: `${sockets.length}.1`, activity_timeout: 120 }) }));
  });
  await page.route(/\/api\/v1\/users\/presence(?:\?.*)?$/, (route) => {
    snapshots++;
    expect(route.request().headers()['x-expected-account']).toBe(String(viewer));
    const ids = new URL(route.request().url()).searchParams.getAll('ids[]');
    expect(ids).toEqual([...new Set(ids)]);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.length).toBeLessThanOrEqual(50);
    expect(ids.every((id) => rows.some((_, index) => id === fixtureId(900 + index)))).toBe(true);
    return route.fulfill({ json: { data: rows.flatMap((presence, index) => {
      const id = fixtureId(900 + index);
      return ids.includes(id) ? [{ id, presence: presence ?? null, last_seen_at: options.seen?.[index] ?? null }] : [];
    }) } });
  });
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
    reads++;
    return route.fulfill({ json: {
      data: rows.map((presence, index) => ({ id: fixtureId(900 + index), name: ['Nara Lestari', 'Raka Dwi', 'Sinta Ayu', 'Dewi Haris'][index],
        email: `user${index}@example.test`, platform_role: null, is_admin: false, is_disabled: false, presence, last_seen_at: options.seen?.[index] })),
      meta: { current_page: 1, last_page: 1, per_page: 25, total: rows.length, next_cursor: null, prev_cursor: null, realtime_presence_channel: directoryChannel },
    } });
  });
  return { beats, sockets, rows, get directoryJoins() { return directoryJoins; }, get reads() { return reads; }, get snapshots() { return snapshots; } };
}

for (const width of [1440, 390]) {
  test(`private presence coalesces compact snapshots; expiry is unknown at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    const fixture = await mockWorkspace(page);
    await page.goto('/users?lang=en');
    await expect(page.getByRole('heading', { name: 'User Directory', exact: true })).toBeVisible();
    await expect.poll(() => fixture.directoryJoins).toBe(1);
    await expect.poll(() => fixture.snapshots).toBe(1);
    expect(fixture.reads).toBe(1);
    await expect(page.getByRole('img', { name: 'Online', exact: true })).toHaveCount(1);
    await expect(page.getByRole('img', { name: 'Idle', exact: true })).toHaveCount(1);
    await expect(page.getByRole('img', { name: 'Offline', exact: true })).toHaveCount(1);
    await expect(page.getByRole('img', { name: 'Presence unavailable', exact: true })).toHaveCount(1);
    const online = page.getByRole('img', { name: 'Online', exact: true });
    await online.hover();
    await expect(page.getByRole('tooltip')).toHaveText('Online');
    await page.screenshot({ path: info.outputPath('users-presence.png'), animations: 'disabled' });
    await page.mouse.move(2, 2);
    await page.clock.fastForward(14_000);
    await expect(online).toHaveCount(0);
    await expect(page.getByRole('img', { name: 'Presence unavailable', exact: true })).toHaveCount(2);
    expect(fixture.reads).toBe(1);
    expect(fixture.snapshots).toBe(1);

    fixture.rows[0] = { state: 'online', expires_at: new Date(+time + 110_000).toISOString() };
    const change = JSON.stringify({ event: 'directory.presence-changed', channel: directoryChannel, data: '{}' });
    fixture.sockets[0]!.send(change);
    fixture.sockets[0]!.send(change);
    await expect(online).toHaveCount(1);
    expect(fixture.reads).toBe(1);
    expect(fixture.snapshots).toBe(2);
    expect(fixture.sockets).toHaveLength(1);
    if (width === 1440) {
      // Revalidation is owned by the presence subscription, not health recovery.
      await page.evaluate(() => window.dispatchEvent(new Event('health:connection-restored')));
      await page.clock.fastForward(500);
      expect(fixture.snapshots).toBe(2);
      expect(fixture.reads).toBe(1);
      await fixture.sockets[0]!.close({ code: 4201 });
      await expect.poll(() => fixture.directoryJoins).toBe(2);
      await expect.poll(() => fixture.snapshots).toBe(3);
      expect(fixture.reads).toBe(1);
    }
  });
}

test('presence leases stop on hidden, offline and sign-out and stay distinct across tabs', async ({ page, context }) => {
  const a = await mockWorkspace(page);
  await page.goto('/dashboard?lang=en');
  await expect.poll(() => a.beats.length).toBe(1);
  expect(a.beats[0]?.active).toBe(true);

  const second = await context.newPage();
  const b = await mockWorkspace(second);
  await second.goto('/dashboard?lang=en');
  await expect.poll(() => b.beats.length).toBe(1);
  expect(b.beats[0]?.tab_id).not.toBe(a.beats[0]?.tab_id);

  await page.evaluate(() => window.dispatchEvent(new Event('fixture-hide')));
  await page.clock.fastForward(95_000);
  expect(a.beats).toHaveLength(1);
  await second.clock.fastForward(122_000);
  await expect.poll(() => b.beats.at(-1)?.active).toBe(false);
  expect(new Set(b.beats.map(({ tab_id }) => tab_id)).size).toBe(1);

  await page.evaluate(() => window.dispatchEvent(new Event('fixture-show')));
  await expect.poll(() => a.beats.length).toBe(2);
  expect(a.beats[1]).toEqual(a.beats[0]);
  await page.evaluate(() => window.dispatchEvent(new Event('fixture-offline')));
  await page.clock.fastForward(95_000);
  expect(a.beats).toHaveLength(2);
  await second.getByRole('button', { name: 'Account menu', exact: true }).click();
  await second.getByRole('group', { name: 'Account menu' }).getByRole('button', { name: 'Sign out', exact: true }).click();
  await second.getByRole('alertdialog').getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(second).toHaveURL(/\/login/);
  const signedOutCount = b.beats.length;
  await second.clock.fastForward(95_000);
  expect(b.beats).toHaveLength(signedOutCount);
  await second.close();
});

test('visible inactivity and trusted interaction send transitions before the next renewal', async ({ page }) => {
  const fixture = await mockWorkspace(page);
  await page.goto('/dashboard?lang=en');
  await expect.poll(() => fixture.beats.length).toBe(1);
  await page.clock.fastForward(11_000);
  await page.getByRole('heading', { level: 1 }).click();
  await page.clock.fastForward(119_000);
  await expect.poll(() => fixture.beats.length).toBeGreaterThan(1);
  expect(fixture.beats.at(-1)?.active).toBe(true);
  const beforeIdle = fixture.beats.length;
  await page.clock.runFor(1600);
  await expect.poll(() => fixture.beats.length).toBe(beforeIdle + 1);
  expect(fixture.beats.at(-1)?.active).toBe(false);
  await page.getByRole('heading', { level: 1 }).click();
  await expect.poll(() => fixture.beats.length).toBe(beforeIdle + 2);
  expect(fixture.beats.at(-1)?.active).toBe(true);
  await page.clock.fastForward(5000);
  await page.getByRole('heading', { level: 1 }).click();
  expect(fixture.beats).toHaveLength(beforeIdle + 2);
});

for (const options of [{ enabled: false }, { socket: false }]) {
  test(`presence starts only when capability and realtime are present: ${JSON.stringify(options)}`, async ({ page }) => {
    const fixture = await mockWorkspace(page, options);
    await page.goto('/users?lang=en');
    await expect(page.getByRole('heading', { name: 'User Directory', exact: true })).toBeVisible();
    await expect.poll(() => fixture.reads).toBe(1);
    await page.clock.fastForward(95_000);
    expect(fixture.beats).toHaveLength(0);
    expect(fixture.directoryJoins).toBe(0);
    await expect(page.locator('.users-avatar [data-presence]')).toHaveCount(0);
  });
}

test('confirmed API recovery reconciles an unavailable Users subscription once, even if it then becomes ready', async ({ page }) => {
  const fixture = await mockWorkspace(page, { pendingJoin: true });
  await page.goto('/users?lang=en');
  await expect.poll(() => fixture.directoryJoins).toBe(1);
  await expect(page.getByText('Nara Lestari', { exact: true })).toBeVisible();
  expect(fixture.reads).toBe(1);

  await page.clock.fastForward(6_000);
  expect(fixture.reads).toBe(1);
  // The health hook has verified HTTP recovery; this is not the browser online event.
  await page.evaluate(() => window.dispatchEvent(new Event('health:connection-restored')));
  await expect.poll(() => fixture.reads).toBe(2);
  fixture.sockets[0]!.send(JSON.stringify({
    event: 'pusher_internal:subscription_succeeded', channel: directoryChannel, data: '{}',
  }));
  await expect.poll(() => fixture.snapshots).toBe(1);
  expect(fixture.reads).toBe(2);

  fixture.sockets[0]!.send(JSON.stringify({ event: 'directory.presence-changed', channel: directoryChannel, data: '{}' }));
  await expect.poll(() => fixture.snapshots).toBe(2);
  expect(fixture.reads).toBe(2);
});

test('avatar shows actual historical presence on focus and touch without calling unknown offline', async ({ browser, baseURL }, info) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 840 }, hasTouch: true });
  try {
    const page = await context.newPage();
    const observed = new Date(+time - 2 * 60 * 60 * 1000).toISOString();
    const coldObservation = new Date(+time - 3 * 24 * 60 * 60 * 1000).toISOString();
    await mockWorkspace(page, { seen: { 0: observed, 2: observed, 3: coldObservation } });
    await page.goto('/users?lang=en');
    const historical = page.getByRole('button', { name: 'Offline. Last seen 2 hours ago', exact: true });
    const unknown = page.getByRole('button', { name: 'Presence unavailable. Last seen 3 days ago', exact: true });
    await expect(historical).toBeVisible();
    await expect(unknown.locator('[data-presence]')).toHaveAttribute('data-presence', 'unknown');
    await expect(page.getByRole('img', { name: 'Online', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Idle', exact: true })).toBeVisible();
    await historical.focus();
    const tooltip = page.getByRole('tooltip');
    await expect(tooltip).toBeVisible();
    await expect(page.locator('[data-slot=tooltip-content] time')).toHaveAttribute('datetime', observed);
    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
    await unknown.tap();
    await expect(tooltip).toBeVisible();
    await expect(page.locator('[data-slot=tooltip-content] time')).toHaveAttribute('datetime', coldObservation);
    await page.screenshot({ path: info.outputPath('historical-presence-touch.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await page.clock.fastForward(52_000);
    await expect(historical).toHaveCount(0);
    const expired = page.getByRole('rowheader', { name: /Sinta Ayu/ })
      .getByRole('button', { name: 'Presence unavailable. Last seen 2 hours ago', exact: true });
    await expect(expired).toBeVisible();
    await expect(page.locator('[data-presence=offline]')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
