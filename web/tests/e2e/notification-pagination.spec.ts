import { expect, test } from '../cross-app-test';

test('pages older unread notifications without treating loaded pages as arrivals', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });

  const rows = Array.from({ length: 60 }, (_, index) => ({
    id: `fixture-${60 - index}`,
    type: 'portal_access_request_submitted',
    created_at: new Date(Date.UTC(2026, 11, 16, 9, 0, 60 - index)).toISOString(),
    read_at: index < 30 ? '2026-12-16T10:00:00Z' : null,
  }));
  let unreadRequests = 0;
  let nextRequests = 0;
  let marked: string | undefined;
  let release: (() => void) | undefined;
  const nextCursor = 'unread-next';
  const base = /\/api\/v1\/(?:teams\/[^/]+\/)?notifications(?:\?.*)?$/;
  await page.route(base, async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const unread = rows.filter((item) => !item.read_at);
    if (query.get('filter') === 'unread' && ++unreadRequests === 1) {
      await new Promise<void>((resolve) => { release = resolve; });
    }
    if (query.get('cursor')) nextRequests++;
    const list = query.get('filter') === 'unread' ? unread : rows;
    const offset = query.get('cursor') ? 25 : 0;
    await route.fulfill({ json: {
      data: list.slice(offset, offset + 25),
      meta: { unread_count: unread.length, next_cursor: list.length > offset + 25 ? nextCursor : null },
    } });
  });
  await page.route(/\/api\/v1\/(?:teams\/[^/]+\/)?notifications\/fixture-\d+\/read$/, async (route) => {
    marked = route.request().url().split('/').at(-2);
    const row = rows.find((item) => item.id === marked)!;
    row.read_at = '2026-12-16T10:00:00Z';
    await route.fulfill({ json: { data: row, meta: { unread_count: rows.filter((item) => !item.read_at).length } } });
  });
  try {
    await page.goto('/login?lang=en');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const bell = page.getByRole('button', { name: 'Notifications', exact: true });
    await expect(bell).toHaveAccessibleDescription('30 unread');
    await bell.click();
    const menu = page.getByRole('dialog', { name: 'Notifications', exact: true });
    const list = menu.locator('.portal-notification-list');
    const all = menu.getByRole('tab', { name: 'All', exact: true });
    const unread = menu.getByRole('tab', { name: 'Unread 30', exact: true });
    await expect(list.getByRole('listitem')).toHaveCount(25);
    await expect(list.locator('[data-unread]')).toHaveCount(0);
    await unread.click();
    await expect.poll(() => Boolean(release)).toBe(true);
    await all.click();
    release!();
    await expect(list.locator('[data-unread]')).toHaveCount(0);
    await unread.click();
    await expect(list.locator('[data-unread]')).toHaveCount(25);
    await expect(menu.getByText('End of list', { exact: true })).toHaveCount(0);
    expect(nextRequests).toBe(0);
    await menu.getByRole('button', { name: 'Load more', exact: true }).click();
    await expect(list.locator('[data-unread]')).toHaveCount(30);
    expect(nextRequests).toBe(1);
    await expect(menu.getByRole('button', { name: 'Load more', exact: true })).toHaveCount(0);
    await list.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await expect(menu.getByText('End of list', { exact: true })).toBeVisible();
    await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'Portal notification' })).toHaveCount(0);
    await list.getByRole('link').last().click();
    await expect.poll(() => marked).toBe('fixture-1');
    await expect(bell).toHaveAccessibleDescription('29 unread');
  } finally { release?.(); }
});
