import { expect, test } from '@playwright/test';

test('shows truthful inbox and device states with whole-row interactions across the shell breakpoints', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  const dir = process.env.PORTAL_INBOX_CAPTURE_DIR;
  let feed: 'empty' | 'loaded' | 'failed' = 'empty';
  let push: 'disabled' | 'enabled' | 'registered' = 'disabled';
  let reads = 0;
  let markCount = 0;
  const items = [
    { id: 'new-fixture', type: 'portal_access_request_submitted', created_at: '2026-12-17T09:12:00Z', read_at: null },
    { id: 'read-fixture', type: 'portal_access_request_submitted', created_at: '2026-12-17T09:03:00Z', read_at: '2026-12-17T10:22:00Z' },
  ];
  await page.route(/\/api\/v1\/(?:teams\/[^/]+\/)?notifications(?:\?.*)?$/, (route) => {
    reads++;
    const unread = new URL(route.request().url()).searchParams.get('filter') === 'unread';
    return feed === 'failed' ? route.fulfill({ status: 503, json: { message: 'Fixture unavailable' } })
      : route.fulfill({ json: { data: feed === 'loaded' ? (unread ? items.filter((item) => !item.read_at) : items) : [], meta: { unread_count: feed === 'loaded' ? 1 : 0, next_cursor: null } } });
  });
  await page.route(/\/api\/v1\/(?:teams\/[^/]+\/)?notifications\/new-fixture\/read$/, (route) => {
    markCount++;
    return route.fulfill({ json: { data: { ...items[0], read_at: '2026-12-17T10:22:00Z' }, meta: { unread_count: 0 } } });
  });
  let pushReads = 0;
  await page.route('**/api/v1/push/config*', (route) => {
    pushReads++;
    return route.fulfill({ json: {
      data: { enabled: push !== 'disabled', public_key: push === 'disabled' ? null : 'synthetic-public-key', registered: push === 'registered' },
    } });
  });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?lang=en$/, { timeout: 15000 });

  const bell = page.getByRole('button', { name: 'Notifications', exact: true, includeHidden: true });
  await bell.click();
  const desktop = page.getByRole('group', { name: 'Notifications', exact: true });
  await expect(desktop.getByText('No notifications yet.', { exact: true })).toBeVisible();
  await expect.poll(() => pushReads).toBeGreaterThan(0);
  await expect(desktop.getByRole('region', { name: 'Device notifications' })).toHaveCount(0);
  if (dir) await page.screenshot({ animations: 'disabled', path: dir + '/1440-light-empty-disabled.png' });
  await page.keyboard.press('Escape');

  feed = 'loaded';
  push = 'enabled';
  for (const { width, scheme } of [
    { width: 1440, scheme: 'light' }, { width: 1440, scheme: 'dark' },
    { width: 390, scheme: 'dark' }, { width: 320, scheme: 'light' },
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: scheme });
    await bell.click();
    const panel = page.getByRole(width >= 768 ? 'group' : 'dialog', { name: 'Notifications', exact: true });
    const links = panel.getByRole('link', { name: /New Portal access request/ });
    await expect(links).toHaveCount(2);
    await expect(links.first()).toHaveAccessibleName(/Unread/);
    await expect(links.last()).not.toHaveAccessibleName(/Unread/);
    await expect(panel.locator('.portal-notification-unread-dot,.lucide-chevron-right')).toHaveCount(0);
    await expect(panel.getByRole('region', { name: 'Device notifications' }).getByRole('button', { name: 'Enable', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const bounds = (await panel.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 0.5);
    expect((await links.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const all = panel.getByRole('tab', { name: 'All', exact: true });
    await all.focus();
    await page.keyboard.press('ArrowRight');
    await expect(panel.getByRole('tab', { name: /Unread/ })).toBeFocused();
    await expect(links).toHaveCount(1);
    await page.keyboard.press('Home');
    await expect(all).toBeFocused();
    await expect(links).toHaveCount(2);
    if (dir) await page.screenshot({ animations: 'disabled', path: dir + '/' + width + '-' + scheme + '-loaded.png' });
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(bell).toBeFocused();
  }

  push = 'registered';
  feed = 'failed';
  const before = reads;
  await bell.click();
  const mobile = page.getByRole('dialog', { name: 'Notifications', exact: true });
  await expect.poll(() => reads).toBeGreaterThan(before);
  await expect(mobile.getByText('Could not refresh notifications.', { exact: true })).toBeVisible();
  await expect(mobile.getByRole('link', { name: /New Portal access request/ })).toHaveCount(2);
  await expect(mobile.getByRole('region', { name: 'Device notifications' })).toHaveCount(0);
  if (dir) await page.screenshot({ animations: 'disabled', path: dir + '/320-light-refetch-retry.png' });
  feed = 'loaded';
  await mobile.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(mobile.getByText('Could not refresh notifications.', { exact: true })).toHaveCount(0);
  await mobile.getByRole('link', { name: /New Portal access request.*Unread/ }).click();
  await expect(page).toHaveURL(/\/users\?lang=en#users-access-requests$/);
  await expect.poll(() => markCount).toBe(1);
});

test('does not offer device setup on iOS before Home Screen or show an unconfigured server warning', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { get: () => 'Synthetic iPhone browser' });
    Reflect.deleteProperty(window, 'PushManager');
  });
  let enabled = false;
  let reads = 0;
  await page.route('**/api/v1/push/config*', (route) => {
    reads++;
    return route.fulfill({ json: {
      data: { enabled, public_key: enabled ? 'synthetic-public-key' : null, registered: false },
    } });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?lang=en$/, { timeout: 15000 });
  const bell = page.getByRole('button', { name: 'Notifications', exact: true, includeHidden: true });
  await bell.click();
  const device = page.getByRole('region', { name: 'Device notifications' });
  await expect.poll(() => reads).toBe(1);
  await expect(device).toHaveCount(0);
  await page.keyboard.press('Escape');

  enabled = true;
  await bell.click();
  await expect(device.getByText('On iPhone or iPad, open Portal from the Home Screen.', { exact: true })).toBeVisible();
  await expect(device.getByRole('button')).toHaveCount(0);
  const dir = process.env.PORTAL_INBOX_CAPTURE_DIR;
  if (dir) await page.screenshot({ animations: 'disabled', path: dir + '/390-light-ios-hint.png' });
});
