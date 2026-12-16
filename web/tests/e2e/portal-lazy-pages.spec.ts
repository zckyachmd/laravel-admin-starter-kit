import { expect, test } from '@playwright/test';

test('Dashboard does not fetch heavy page chunks; slow page navigation keeps the Portal shell', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  let loads = 0;
  let release = () => {};
  const hold = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/assets\/(?:users-directory|account-page|instance-settings)-[^/]+\.js$/, async (route) => {
    loads++;
    await hold;
    await route.continue();
  });

  try {
    await page.goto('/login?lang=en');
    await page.locator('[name=identifier]').fill('browser-fixture@example.test');
    await page.locator('[name=password]').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible({ timeout: 15000 });
    expect(loads).toBe(0);

    await page.locator('.dashboard-overview-card').getByRole('link', { name: /Security/ }).click();
    await expect.poll(() => loads).toBeGreaterThan(0);
    await expect(page.getByRole('status').filter({ hasText: 'Loading page…' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();
    await expect(page.locator('.portal-footer')).toBeVisible();
    release();
    await expect(page.getByRole('heading', { name: 'Account', exact: true, level: 1 })).toBeVisible();
    await expect(page.locator('#account-security')).toBeFocused();
    await expect(page.getByRole('status').filter({ hasText: 'Loading page…' })).toHaveCount(0);

    await page.goto('/users?lang=en#users-roles');
    await expect(page.getByRole('heading', { name: 'User Directory', exact: true })).toBeVisible();
    await expect(page.locator('#users-roles')).toBeFocused();
    await page.route(/\/assets\/instance-settings-[^/]+\.js$/, (route) => route.abort());
    await page.getByRole('link', { name: 'Instance Settings', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'This page could not load.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();
  } finally {
    release();
  }
});

test('protected history navigation uses the matched title without remounting the mobile shell', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login?lang=id');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page).toHaveTitle('Dasbor - Laravel Portal Starter Kit');
  await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
  const shell = page.locator('.portal-workspace');
  await shell.evaluate((node) => node.setAttribute('data-fixture-mounted', 'original'));

  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const drawer = page.locator('.portal-drawer');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: 'Pengguna' }).click();
  await drawer.getByRole('link', { name: 'Daftar Pengguna', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Daftar Pengguna', exact: true })).toBeVisible();
  await expect(page).toHaveTitle('Daftar Pengguna - Laravel Portal Starter Kit');
  await expect(drawer).not.toBeVisible();
  await expect(shell).toHaveAttribute('data-fixture-mounted', 'original');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
  await expect(page).toHaveTitle('Dasbor - Laravel Portal Starter Kit');
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Daftar Pengguna', exact: true })).toBeVisible();
  await expect(page).toHaveTitle('Daftar Pengguna - Laravel Portal Starter Kit');
  await expect(shell).toHaveAttribute('data-fixture-mounted', 'original');
});
