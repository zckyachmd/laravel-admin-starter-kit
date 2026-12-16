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
  await expect(page.getByRole('heading', { name: 'Koneksi internet terputus' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Akses belum bisa diperiksa' })).toHaveCount(0);
  expect(requests).toBe(0);

  await page.evaluate(() => {
    Reflect.deleteProperty(navigator, 'onLine');
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(new Event('online'));
  });
  await expect(page.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();
  expect(requests).toBeGreaterThanOrEqual(1); // Redirect to guest login may also verify the session.
  await expect(page.getByRole('heading', { name: 'Koneksi internet terputus' })).toHaveCount(0);
});

test('a server error while online remains an access check failure', async ({ page }) => {
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status: 503, json: {} }));
  await page.goto('/dashboard?lang=id');
  await expect(page.getByRole('heading', { name: 'Akses belum bisa diperiksa' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Koneksi internet terputus' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Coba lagi' })).toBeVisible();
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

for (const width of [320, 390, 1440]) {
  test(`retry has a stable, comfortable button and no copy below it at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: width < 700 ? 'dark' : 'light', reducedMotion: 'reduce' });
    let count = 0;
    let release = () => {};
    const pending = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/v1/auth/session', async (route) => {
      count++;
      if (count === 2) await pending;
      await route.fulfill({ status: 503, json: {} });
    });
    try {
      await page.goto('/dashboard?lang=id');
      const button = page.getByRole('button', { name: 'Coba lagi', exact: true });
      await expect(button).toBeVisible();
      await expect(page.locator('.error-layout main')).toBeVisible();
      await expect(page.locator('.auth, .portal-workspace')).toHaveCount(0);
      const before = await button.boundingBox();
      expect(before?.height).toBeGreaterThanOrEqual(44);
      expect(before?.width).toBeGreaterThanOrEqual(170);
      const capture = process.env.PORTAL_CONNECTION_CAPTURE_DIR;
      if (capture) await page.screenshot({ path: `${capture}/connection-unavailable-${width}.png`, animations: 'disabled' });
      await button.click();
      const checking = page.getByRole('button', { name: 'Memeriksa akses…' });
      await expect(checking).toBeVisible();
      await expect(checking).toHaveAttribute('aria-busy', 'true');
      expect((await checking.boundingBox())?.width).toBe(before?.width);
      expect((await checking.boundingBox())?.height).toBe(before?.height);
      await expect(page.locator('.connection-status-action + *')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    } finally {
      release();
    }
  });
}

test('server retries are bounded and honor Retry-After', async ({ page }) => {
  const requests: number[] = [];
  await page.route('**/api/v1/auth/session', async (route) => {
    requests.push(Date.now());
    await route.fulfill({ status: requests.length === 1 ? 429 : 503,
      headers: requests.length === 1 ? { 'Retry-After': '2' } : {}, json: {} });
  });
  await page.goto('/dashboard?lang=en');
  const retry = page.getByRole('button', { name: 'Try again', exact: true });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect.poll(() => requests.length, { timeout: 9000 }).toBe(3);
  expect((requests[1] ?? 0) - (requests[0] ?? 0)).toBeGreaterThanOrEqual(1800);
  await page.waitForTimeout(1100);
  expect(requests).toHaveLength(3);
  await retry.click();
  await expect.poll(() => requests.length).toBe(4);
});
