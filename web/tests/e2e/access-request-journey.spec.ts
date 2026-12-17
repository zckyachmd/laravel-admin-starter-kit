import { expect, test, type Page } from '../cross-app-test';

async function login(page: Page, identifier: string, password: string) {
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username', { exact: true }).fill(identifier);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('a signed-in member requests access, admin reviews it, and reapplying does not grant access', async ({ browser, page, baseURL }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password || !baseURL) throw new Error('Run via the disposable cross-app fixture.');
  const second = await browser.newContext({ baseURL });
  const member = await second.newPage();
  const reason = 'Cross-app fixture: permission to view the internal workspace.';
  try {
    await login(page, 'browser-fixture@example.test', password);
    await expect(page).toHaveURL(/\/dashboard/);
    const bell = page.getByRole('button', { name: 'Notifications', exact: true, includeHidden: true });
    await bell.click();
    const inbox = page.getByRole('group', { name: 'Notifications', exact: true });
    await expect(inbox.getByText('No notifications yet.', { exact: true })).toBeVisible();
    await expect(inbox.getByText('New access requests will appear here.', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(inbox).toBeHidden();

    await login(member, 'browser-member@example.test', password);
    const request = member.getByRole('region', { name: 'Request Portal access' });
    await expect(request.getByLabel('Why do you need access?')).toBeVisible();
    await request.getByLabel('Why do you need access?').fill(reason);
    await request.getByRole('button', { name: 'Send request' }).click();
    await expect(request.getByText('Awaiting review', { exact: true })).toBeVisible();
    await expect(request.getByRole('button', { name: 'Send request' })).toHaveCount(0);
    expect((await member.request.get('/api/v1/auth/session')).status()).toBe(403);

    expect((await member.request.get('/api/v1/notifications')).status()).toBe(403);
    // The fixture has no live Reverb; wait for the worker before opening the panel.
    async function waitForDeliveredNotifications(total: number) {
      await expect.poll(async () => {
        const response = await page.request.get('/api/v1/notifications');
        return response.ok() ? (await response.json()).data.length : -1;
      }).toBe(total);
    }
    await waitForDeliveredNotifications(1);
    await bell.click();
    await expect(inbox.getByText('New Portal access request', { exact: true })).toBeVisible();
    await expect(bell).toHaveAccessibleDescription('1 unread');
    await expect(inbox.getByText(reason, { exact: true })).toHaveCount(0);
    await expect(inbox.getByRole('button', { name: 'Mark as read', exact: true })).toHaveCount(0);
    const row = inbox.locator('.portal-notification-row .portal-notification-link').first();
    const write = page.waitForResponse((response) => response.request().method() === 'PATCH' && response.url().endsWith('/read'));
    await row.click({ position: { x: 2, y: 2 } });
    expect((await write).status()).toBe(200);
    await expect(page).toHaveURL(/\/access-requests\?lang=en$/);
    await expect(bell).toHaveAccessibleDescription('0 unread');
    await expect(bell.locator('.portal-notification-badge')).toHaveCount(0);
    await expect(inbox).toBeHidden();
    const monitor = page.getByRole('region', { name: 'Portal access requests' });
    await expect(monitor.getByText(reason, { exact: true })).toBeVisible();
    await monitor.getByRole('button', { name: 'Mark reviewed', exact: true }).click();
    await expect(monitor.getByText('Mark this request as reviewed? This does not grant Portal access.', { exact: true })).toBeVisible();
    await monitor.getByRole('button', { name: 'Mark reviewed', exact: true }).click();
    await expect(monitor.getByText('Request marked as reviewed.', { exact: true })).toBeVisible();

    await request.getByRole('button', { name: 'Refresh status' }).click();
    await expect(request.getByText('Reviewed', { exact: true })).toBeVisible();
    await request.getByLabel('Why do you need access?').fill('Cross-app fixture: another request after review.');
    await request.getByRole('button', { name: 'Send request' }).click();
    await expect(request.getByText('Awaiting review', { exact: true })).toBeVisible();
    expect((await member.request.get('/api/v1/auth/session')).status()).toBe(403);

    await waitForDeliveredNotifications(2);
    await page.setViewportSize({ width: 375, height: 812 });
    await bell.click();
    const mobile = page.getByRole('dialog', { name: 'Notifications', exact: true });
    await expect(mobile.getByRole('link', { name: 'New Portal access request' })).toHaveCount(2);
    await expect(bell).toHaveAccessibleDescription('1 unread');
    await expect(mobile.getByRole('button', { name: 'Mark as read' })).toHaveCount(0);
    const tabs = mobile.getByRole('tablist', { name: 'Notification filters' });
    const all = tabs.getByRole('tab', { name: 'All', exact: true });
    await expect(all).toHaveAttribute('aria-selected', 'true');
    await all.press('ArrowRight');
    await expect(tabs.getByRole('tab', { name: 'Unread 1', exact: true })).toBeFocused();
    await expect(mobile.getByRole('listitem')).toHaveCount(1);
    const unreadRow = mobile.getByRole('tabpanel').locator('.portal-notification-row[data-unread]');
    await expect(unreadRow).toHaveCount(1);
    await expect(unreadRow.getByRole('link')).toHaveAccessibleName(/Unread$/);
    await expect(unreadRow.locator('.portal-notification-unread-dot')).toHaveCount(0);
    await unreadRow.locator('time').click();
    await expect(mobile).toBeHidden();
    await expect(bell).toHaveAccessibleDescription('0 unread');
    await bell.click();
    await mobile.getByRole('tab', { name: 'Unread', exact: true }).click();
    await expect(mobile.getByText('No unread notifications.', { exact: true })).toBeVisible();
    await expect(mobile.getByText('End of list', { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  } finally {
    await second.close();
  }
});

test('Inbox reopens with its previous contents while a fresh request is pending', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Run via the disposable cross-app fixture.');
  await page.setViewportSize({ width: 1440, height: 900 });
  let reads = 0;
  let unblock = () => {};
  const pending = new Promise<void>((resolve) => { unblock = resolve; });
  const one = { id: 'one', type: 'portal_access_request_submitted', created_at: '2026-12-15T15:00:00Z', read_at: null };
  await page.route('**/api/v1/notifications', async (route) => {
    const readNumber = ++reads;
    if (readNumber === 2) await pending;
    if (readNumber === 4) {
      await route.fulfill({ status: 403, json: { message: 'Forbidden' } });
    } else if (readNumber === 3) {
      await route.fulfill({ status: 503, json: { message: 'Unavailable' } });
    } else {
      await route.fulfill({ json: { data: readNumber === 1 ? [one] : [one, { ...one, id: 'two' }], meta: { unread_count: readNumber } } });
    }
  });
  await login(page, 'browser-fixture@example.test', password);
  await expect(page).toHaveURL(/\/dashboard/);
  const bell = page.getByRole('button', { name: 'Notifications', exact: true, includeHidden: true });
  await expect(bell).toHaveAccessibleDescription('1 unread');
  await bell.click();
  const inbox = page.getByRole('group', { name: 'Notifications', exact: true });
  await expect(inbox.getByRole('link', { name: 'New Portal access request' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await bell.click();
  const sheet = page.getByRole('dialog', { name: 'Notifications', exact: true });
  await expect.poll(() => reads).toBe(2);
  await expect(bell).toHaveAccessibleDescription('1 unread');
  await expect(sheet.getByText('Loading notifications…', { exact: true })).toHaveCount(0);
  unblock();
  await expect(bell).toHaveAccessibleDescription('2 unread');
  await page.keyboard.press('Escape');
  await bell.click();
  await expect(sheet.getByText('Could not refresh notifications.', { exact: true })).toBeVisible();
  await expect(bell).toHaveAccessibleDescription('2 unread');
  await sheet.getByRole('button', { name: 'Try again' }).click();
  await expect(sheet.getByText('Notifications are not available for this account.', { exact: true })).toBeVisible();
  await expect(bell.locator('.portal-notification-badge')).toHaveCount(0);
  await expect(sheet.getByRole('link', { name: 'New Portal access request' })).toHaveCount(0);
});
