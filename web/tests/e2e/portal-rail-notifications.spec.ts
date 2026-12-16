import { expect, test } from '@playwright/test';

test('collapsed rail stays inside its column and opens a clickable flyout on Users', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/api/v1/notifications', (route) => route.fulfill({ json: {
    data: [{ id: 'rail-fixture', created_at: '2026-12-15T15:00:00Z', read_at: null }],
    meta: { unread_count: 1 },
  } }));
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Users', exact: true }).click();
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'User Directory', exact: true }).click();
  await expect(page).toHaveURL(/\/users\?lang=en$/);
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(page.locator('.portal-workspace')).toHaveAttribute('data-collapsed', 'true');
  await expect(page.locator('.portal-sidebar')).toHaveCSS('width', '56px');

  const rail = page.locator('.portal-sidebar');
  const users = rail.getByRole('button', { name: 'Users', exact: true });
  const railBounds = (await rail.boundingBox())!;
  const icons = rail.locator('.portal-nav-item > svg');
  await expect(rail.getByRole('link', { name: 'Activity', exact: true })).toBeVisible();
  await expect(icons).toHaveCount(5);
  const iconRows: number[] = [];
  for (const icon of await icons.all()) {
    const bounds = (await icon.boundingBox())!;
    expect(bounds.x + bounds.width / 2).toBeCloseTo(railBounds.x + railBounds.width / 2, 0);
    iconRows.push(bounds.y + bounds.height / 2);
  }
  for (let i = 1; i < iconRows.length; i++) expect(iconRows[i]! - iconRows[i - 1]!).toBeCloseTo(40, 0);
  const trigger = (await users.boundingBox())!;
  expect(trigger.x + trigger.width).toBeLessThanOrEqual(railBounds.x + railBounds.width);
  await users.click();
  const flyout = page.getByRole('group', { name: 'Users', exact: true });
  expect((await flyout.boundingBox())!.x).toBeGreaterThanOrEqual(railBounds.x + railBounds.width);
  await flyout.getByRole('link', { name: 'Role access', exact: true }).click();
  await expect(page).toHaveURL(/\/users\?lang=en#users-roles$/);
  await expect(flyout).toBeHidden();
  await expect(page.locator('#users-roles')).toBeFocused();

  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const bell = page.getByRole('button', { name: 'Notifications', exact: true, includeHidden: true });
    await bell.click();
    const panel = page.getByRole(width === 1440 ? 'group' : 'dialog', { name: 'Notifications', exact: true });
    await expect(bell.locator('.portal-notification-badge')).toBeVisible();
    const bounds = (await panel.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 0.5);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(bell).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test('Dashboard hero stays behind a collapsed sidebar flyout', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible({ timeout: 15000 });
  const capture = process.env.PORTAL_RAIL_CAPTURE_DIR;
  if (capture) await page.screenshot({ path: `${capture}/dashboard-expanded.png`, animations: 'disabled' });
  await page.getByRole('button', { name: 'Collapse sidebar', exact: true }).click();
  const sidebar = page.locator('.portal-sidebar');
  await expect(sidebar).toHaveCSS('width', '56px');
  await sidebar.getByRole('button', { name: 'Users', exact: true }).click();
  const submenu = sidebar.getByRole('group', { name: 'Users', exact: true });
  const roleAccess = submenu.getByRole('link', { name: 'Role access', exact: true });

  await expect(roleAccess).toBeVisible();
  if (capture) await page.screenshot({ path: `${capture}/dashboard-collapsed.png`, animations: 'disabled' });

  // A bounding box alone can look correct while the hero still intercepts a click.
  await expect.poll(() => roleAccess.evaluate((option) => {
    const hero = document.querySelector('.dashboard-hero');
    if (!hero) return null;
    const a = option.getBoundingClientRect();
    const b = hero.getBoundingClientRect();
    const left = Math.max(a.left, b.left);
    const top = Math.max(a.top, b.top);
    const right = Math.min(a.right, b.right);
    const bottom = Math.min(a.bottom, b.bottom);
    if (left >= right || top >= bottom) return null;
    const x = (left + right) / 2, y = (top + bottom) / 2;
    const [front, ...behind] = document.elementsFromPoint(x, y);
    return { overHero: behind.includes(hero), onTop: option.contains(front ?? null) };
  })).toEqual({ overHero: true, onTop: true });
  await roleAccess.click();
  await expect(page).toHaveURL(/\/users\?lang=en#users-roles$/);
  await expect(submenu).toBeHidden();
  await expect(page.locator('#users-roles')).toBeVisible();

  await page.getByRole('button', { name: 'Expand sidebar', exact: true }).click();
  const railGroup = sidebar.getByRole('button', { name: 'Users', exact: true });
  await expect(railGroup).toHaveAttribute('data-active', 'true');
  expect(await railGroup.getAttribute('aria-current')).toBeNull();
  await expect(sidebar.getByRole('link', { name: 'Role access', exact: true })).toHaveAttribute('aria-current', 'page');
  if (capture) await page.screenshot({ path: `${capture}/users-expanded.png`, animations: 'disabled' });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Menu', exact: true });
  const drawerGroup = drawer.getByRole('button', { name: 'Users', exact: true });
  await expect(drawerGroup).toHaveAttribute('data-active', 'true');
  expect(await drawerGroup.getAttribute('aria-current')).toBeNull();
  await expect(drawer.getByRole('link', { name: 'Role access', exact: true })).toHaveAttribute('aria-current', 'page');
  if (capture) await page.screenshot({ path: `${capture}/users-mobile.png`, animations: 'disabled' });
});

test('device push keeps its last verified status while reopening', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  let reads = 0;
  const release = new Map<number, () => void>();
  await page.route('**/api/v1/push/config*', async (route) => {
    const read = ++reads;
    if (read !== 1) await new Promise<void>((resolve) => { release.set(read, resolve); });
    if (read === 3) {
      await route.fulfill({ status: 403, json: { message: 'Forbidden' } });
    } else {
      await route.fulfill({ json: { data: { enabled: true, public_key: 'synthetic-browser-fixture', registered: read === 2 } } });
    }
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const bell = page.getByRole('button', { name: 'Notifications', exact: true, includeHidden: true });
  await bell.click();
  const controls = page.getByRole('region', { name: 'Device notifications' });
  await expect(controls.getByRole('button', { name: 'Enable' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(controls).toBeHidden();

  await bell.click();
  await expect.poll(() => release.has(2)).toBe(true);
  await expect(controls.getByRole('button', { name: 'Enable' })).toBeVisible();
  release.get(2)!();
  await expect(controls).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 390, height: 844 });
  await bell.click();
  await expect.poll(() => release.has(3)).toBe(true);
  await expect(controls).toHaveCount(0);
  release.get(3)!();
  await expect(controls.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(controls.getByRole('button', { name: 'Enable' })).toHaveCount(0);
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`inbox keeps its frame and updates the bell while closed at ${viewport.width}px`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Use the disposable cross-app fixture.');
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let reads = 0;
    const releases = new Map<number, () => void>();
    await page.route(/\/api\/v1\/(?:teams\/[^/]+\/)?notifications(?:\?.*)?$/, async (route) => {
      const read = ++reads;
      await new Promise<void>((resolve) => { releases.set(read, resolve); });
      const total = read === 1 ? 11 : read === 2 ? 2 : 7;
      await route.fulfill({ json: { data: Array.from({ length: total }, (_, index) => ({
        id: String(index), created_at: '2026-12-15T15:00:00Z', read_at: null,
      })), meta: { unread_count: total } } });
    });
    let releasePush: (() => void) | undefined;
    await page.route('**/api/v1/push/config*', async (route) => {
      await new Promise<void>((resolve) => { releasePush = resolve; });
      await route.fulfill({ json: { data: { enabled: true, public_key: 'synthetic-key', registered: true } } });
    });

    try {
      await page.goto('/login?lang=en');
      await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page).toHaveURL(/\/dashboard\?lang=en$/, { timeout: 15000 });
      const bell = page.getByRole('button', { name: 'Notifications', exact: true, includeHidden: true });
      await bell.click();
      const inbox = page.getByRole(viewport.width < 768 ? 'dialog' : 'group', { name: 'Notifications', exact: true });
      const close = inbox.getByRole('button', { name: 'Close menu' });
      const skeleton = inbox.locator('.portal-notification-skeleton');
      await expect(skeleton).toHaveCSS('opacity', '1');
      await expect(skeleton.locator('.portal-notifications-count')).toHaveCount(0);
      await expect(skeleton.locator('li').first()).toBeInViewport();
      const loadingRow = skeleton.locator('.portal-notification-row').first();
      const loadingGeometry = await Promise.all([
        loadingRow.boundingBox(),
        loadingRow.locator('.portal-notification-icon').boundingBox(),
      ]);
      const captureDir = process.env.PORTAL_INBOX_CAPTURE_DIR;
      if (captureDir) await inbox.screenshot({ path: `${captureDir}/${viewport.width}-loading.png` });
      const frame = (await inbox.boundingBox())!;
      const closeBefore = await close.boundingBox();
      expect(frame.x + frame.width).toBeLessThanOrEqual(viewport.width);
      await expect.poll(() => releases.has(1)).toBe(true);
      await close.click();
      await expect(inbox).toBeHidden();
      await expect(bell).toBeFocused();
      expect(reads).toBe(1);
      releases.get(1)!();
      await expect(bell).toHaveAccessibleDescription('11 unread');
      await bell.click();
      await expect.poll(() => releases.has(2)).toBe(true);
      releases.get(2)!();
      await expect(bell).toHaveAccessibleDescription('2 unread');
      await expect(inbox.getByText('End of list', { exact: true })).toHaveCount(0);
      const liveRow = inbox.getByRole('listitem').first();
      const liveGeometry = await Promise.all([
        liveRow.boundingBox(),
        liveRow.locator('.portal-notification-icon').boundingBox(),
      ]);
      for (const [index, placeholder] of loadingGeometry.entries()) {
        const live = liveGeometry[index]!;
        for (const edge of ['x', 'y', 'width', 'height'] as const) {
          expect(Math.abs(placeholder![edge] - live[edge]), `row geometry ${index} ${edge}`).toBeLessThanOrEqual(1);
        }
      }
      if (captureDir) await inbox.screenshot({ path: `${captureDir}/${viewport.width}-loaded.png` });
      expect((await inbox.boundingBox())!.width).toBe(frame.width);
      expect(await close.boundingBox()).toEqual(closeBefore);
      await expect(inbox.getByRole('region', { name: 'Device notifications' })).toHaveCount(0);
      await expect.poll(() => Boolean(releasePush)).toBe(true);
      releasePush!();
      await expect(bell).toHaveAccessibleDescription('2 unread');
      await close.click();
      await bell.click();
      await expect(bell).toHaveAccessibleDescription('2 unread');
      await expect(skeleton).toHaveCount(0);
      await expect.poll(() => releases.has(3)).toBe(true);
      releases.get(3)!();
      await expect(bell).toHaveAccessibleDescription('7 unread');
      await expect(bell).not.toHaveAccessibleDescription('11 unread');
      await expect(close).toBeVisible();
    } finally {
      releases.forEach((resolve) => resolve());
      releasePush?.();
    }
  });
}

for (const width of [1440, 390]) {
  test(`end marker stays inside the notification scroll area at ${width}px`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Use the disposable cross-app fixture.');
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route(/\/api\/v1\/(?:teams\/[^/]+\/)?notifications(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: Array.from({ length: new URL(route.request().url()).searchParams.get('filter') === 'unread' ? 2 : 10 }, (_, index) => ({
        id: String(index), created_at: '2026-12-15T15:00:00Z', read_at: index < 2 ? null : '2026-12-15T15:01:00Z',
      })),
      meta: { unread_count: 2, next_cursor: null },
    } }));
    await page.route('**/api/v1/push/config*', (route) => route.fulfill({ json: {
      data: { enabled: true, public_key: 'synthetic-key', registered: false },
    } }));
    await page.goto('/login?lang=en');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('button', { name: 'Notifications', exact: true }).click();
    const inbox = page.getByRole(width < 768 ? 'dialog' : 'group', { name: 'Notifications', exact: true });
    const list = inbox.locator('.portal-notification-list');
    const footer = list.locator('footer').filter({ hasText: 'End of list' });
    await expect(footer).toHaveCount(1);
    await expect(footer).toBeHidden();
    await expect(inbox.getByRole('region', { name: 'Device notifications' })).toBeVisible();
    const dropdownBeforeScroll = await inbox.boundingBox();
    const listBeforeScroll = (await list.boundingBox())!;
    await list.evaluate((node) => { node.scrollTop = node.scrollHeight; });
    await expect(footer).toBeVisible();
    await expect(footer).toBeInViewport();
    const footerBounds = (await footer.boundingBox())!;
    expect(Math.abs(listBeforeScroll.y + listBeforeScroll.height - footerBounds.y - footerBounds.height)).toBeLessThanOrEqual(1);
    expect(await inbox.boundingBox()).toEqual(dropdownBeforeScroll);
    expect(await list.boundingBox()).toEqual(listBeforeScroll);
    await list.evaluate((node) => { node.scrollTop = 0; });
    await expect(footer).toBeHidden();
    await inbox.getByRole('tab', { name: /unread/i }).click();
    await expect(list.getByRole('listitem')).toHaveCount(2);
    expect(await list.evaluate((node) => node.scrollHeight - node.clientHeight)).toBe(0);
    await expect(footer).toHaveCount(0);
  });
}

for (const scenario of [
  { locale: 'en', width: 1440, identifier: 'Email address or username', password: 'Password', signIn: 'Sign in',
    bell: 'Notifications', region: 'Device notifications', activate: 'Enable', pending: 'Enabling…', target: 36 },
  { locale: 'id', width: 320, identifier: 'Alamat email atau nama pengguna', password: 'Kata sandi', signIn: 'Masuk',
    bell: 'Notifikasi', region: 'Notifikasi perangkat', activate: 'Aktifkan', pending: 'Mengaktifkan…', target: 44 },
] as const) {
  test.describe(`device activation at ${scenario.width}px`, () => {
    test.use({ viewport: { width: scenario.width, height: 844 }, hasTouch: scenario.width === 320, reducedMotion: 'reduce' });

    test('aligns icon, copy and action without shifting during permission', async ({ page }) => {
      const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
      if (!password) throw new Error('Use the disposable cross-app fixture.');
      await page.addInitScript(() => {
        Notification.requestPermission = () => new Promise<NotificationPermission>((resolve) => {
          Reflect.set(window, 'resolveDevicePermission', resolve);
        });
      });
      await page.route('**/api/v1/push/config*', (route) => route.fulfill({
        json: { data: { enabled: true, public_key: 'synthetic-browser-fixture', registered: false } },
      }));
      await page.goto(`/login?lang=${scenario.locale}`);
      await page.getByLabel(scenario.identifier).fill('browser-fixture@example.test');
      await page.getByLabel(scenario.password, { exact: true }).fill(password);
      await page.getByRole('button', { name: scenario.signIn, exact: true }).click();
      await page.getByRole('button', { name: scenario.bell, exact: true }).click();
      const row = page.getByRole('region', { name: scenario.region });
      const action = row.getByRole('button', { name: scenario.activate, exact: true });
      await expect(action).toBeEnabled();

      const regionBounds = (await row.boundingBox())!;
      const icon = (await row.locator('.portal-notification-icon').boundingBox())!;
      const copy = (await row.getByRole('status').boundingBox())!;
      const button = (await action.boundingBox())!;
      const middle = (bounds: typeof button) => bounds.y + bounds.height / 2;
      expect(middle(icon)).toBeCloseTo(middle(copy), 0);
      expect(middle(copy)).toBeCloseTo(middle(button), 0);
      expect(button.height).toBeGreaterThanOrEqual(scenario.target);
      expect(button.x + button.width).toBeLessThanOrEqual(regionBounds.x + regionBounds.width);
      expect(copy.x + copy.width).toBeLessThan(button.x);

      await action.click();
      const pending = row.getByRole('button', { name: scenario.pending, exact: true });
      await expect(pending).toBeDisabled();
      await expect(pending).toHaveAttribute('aria-busy', 'true');
      expect(await pending.boundingBox()).toEqual(button);
      expect(await row.boundingBox()).toEqual(regionBounds);
      await page.evaluate(() => Reflect.get(window, 'resolveDevicePermission')('default'));
      await expect(action).toBeEnabled();
    });
  });
}
