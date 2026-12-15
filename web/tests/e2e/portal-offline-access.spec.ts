import { expect, test } from '@playwright/test';

test('offline session gate waits for connectivity before its first request', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/v1/auth/capabilities', async (route) => {
    // Connectivity drops between loading public capabilities and checking access.
    const response = await route.fetch();
    await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, value: false }));
    await route.fulfill({ response });
  });
  let requests = 0;
  await page.route('**/api/v1/auth/session', (route) => {
    requests++;
    return route.continue();
  });

  await page.goto('/dashboard?lang=id');
  await expect(page.getByRole('heading', { name: 'Koneksi terputus' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Akses belum bisa diperiksa' })).toHaveCount(0);
  expect(requests).toBe(0);

  await page.evaluate(() => {
    Reflect.deleteProperty(navigator, 'onLine');
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(new Event('online'));
  });
  await expect(page.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();
  expect(requests).toBeGreaterThanOrEqual(1); // Redirect to guest login may also verify the session.
  await expect(page.getByRole('heading', { name: 'Koneksi terputus' })).toHaveCount(0);
});

test('a server error while online remains an access check failure', async ({ page }) => {
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status: 503, json: {} }));
  await page.goto('/dashboard?lang=id');
  await expect(page.getByRole('heading', { name: 'Akses belum bisa diperiksa' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Koneksi terputus' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Periksa sesi lagi' })).toBeVisible();
});

test('going offline keeps the mounted workspace, but reconnect respects a server denial', async ({ page, context }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Run with the disposable cross-app fixture.');
  await page.goto('/login?lang=en');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const dashboard = page.getByRole('heading', { name: 'Dashboard', exact: true });
  await expect(dashboard).toBeVisible();
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status: 403, json: {} }));
  await context.setOffline(true);
  await expect(page.getByText('You’re offline.', { exact: false })).toBeVisible();
  await expect(dashboard).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByRole('heading', { name: 'You don’t have access' })).toBeVisible();
  await expect(dashboard).toHaveCount(0);
});
