import { expect, test } from '@playwright/test';

const segment = process.env.CROSS_APP_PORTAL_PREFIX ?? '';
const prefix = segment ? `/${segment}` : '';
const scope = prefix + '/';

test('installs the scoped worker with push off and cold-reloads only the public fallback', async ({ page, context, request, baseURL }) => {
  const script = scope + 'sw.js';
  const asset = scope + 'offline.html';
  const response = await request.get(script);
  expect(response.headers()['content-type']).toContain('application/javascript');
  expect(response.headers()['cache-control']).toBe('no-cache');
  expect(await request.post(script).then((result) => result.status())).toBe(404);
  expect(await request.get(scope + 'portal-push-sw.js').then((result) => result.status())).toBe(404);
  expect(await request.get((prefix ? '' : '/other') + '/sw.js').then((result) => result.status())).toBe(404);
  const fallback = await request.get(asset);
  expect(fallback.status()).toBe(200);
  expect(fallback.headers()['x-robots-tag']).toContain('noindex');
  expect(fallback.headers()['content-security-policy']).toContain("default-src 'none'");
  expect(await request.post(asset).then((result) => result.status())).toBe(404);
  expect(await request.get((prefix ? '' : '/other') + '/offline.html').then((result) => result.status())).toBe(404);

  const captures = process.env.PORTAL_CONNECTION_CAPTURE_DIR;
  if (captures) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  }
  await page.goto(scope + 'login?lang=en');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start from the disposable cross-app fixture.');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(baseURL + scope + 'dashboard?lang=en');
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
    .toBe(baseURL + script);
  expect(await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return registration.scope;
  })).toBe(baseURL + scope);
  const keys = await page.evaluate(async () => {
    const names = await caches.keys();
    return (await Promise.all(names.map(async (name) => (await (await caches.open(name)).keys()).map((entry) => entry.url)))).flat();
  });
  expect(keys).toEqual([baseURL + asset]);

  const onlineMissing = await page.goto(scope + 'missing-offline-fixture');
  expect(onlineMissing?.status()).toBe(404);
  expect(onlineMissing?.fromServiceWorker()).toBe(false);
  const original = scope + 'dashboard?lang=id&proof=offline-url-marker#local-marker';
  await page.goto(original);
  await context.setOffline(true);
  try {
    const result = await page.reload();
    expect(result?.status()).toBe(503);
    expect(result?.fromServiceWorker()).toBe(true);
    expect(result?.headers()['cache-control']).toBe('no-store');
    await expect(page.getByRole('heading', { name: 'Koneksi internet terputus' })).toBeVisible();
    await expect(page.getByText('Browser Fixture Admin')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Coba lagi' })).toHaveAttribute('href', scope + 'login?lang=id');
    await expect(page.locator('script[src]')).toHaveCount(0);
    await expect(page.locator('script:not([src])')).toHaveCount(1);
    await expect(page.getByRole('banner')).toHaveCount(1);
    await expect(page.getByText('Portal · Status koneksi')).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Offline');
    const appearance = page.getByRole('button', { name: 'Ganti ke tema gelap' });
    if (captures) await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await appearance.click();
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
    const reopen = page.getByRole('link', { name: 'Coba lagi' });
    await reopen.focus();
    await expect(reopen).toBeFocused();
    if (captures) await page.screenshot({ path: `${captures}/cold-offline-${segment || 'root'}-390.png`, animations: 'disabled' });

    const uncached = await page.evaluate(async () => Promise.all([
      fetch('/api/v1/auth/session', { cache: 'no-store' }),
      fetch('/api/v1/auth/logout', { method: 'POST' }),
    ].map(async (request) => {
      try { await request; return false; } catch { return true; }
    })));
    expect(uncached).toEqual([true, true]);
    await page.locator('.offline-language summary').focus();
    await page.keyboard.press('Enter');
    if (captures) await page.screenshot({ path: `${captures}/offline-language-${segment || 'root'}-390.png`, animations: 'disabled' });
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
    await expect(page.getByText('Portal · Connection status')).toBeVisible();
    await expect(page.locator('.offline-language summary')).toBeFocused();
    expect(await page.evaluate(() => [
      localStorage.getItem('portal.auth.language'), localStorage.getItem('portal.auth.appearance'),
    ])).toEqual(['en', 'dark']);

    let healthRequests = 0;
    await page.route('**/api/v1/health', async (route) => {
      const request = route.request();
      expect(new URL(request.url()).search).toBe('');
      const headers = await request.allHeaders();
      expect(headers.referer).toBeUndefined();
      expect(headers.cookie).toBeUndefined();
      expect(headers.authorization).toBeUndefined();
      healthRequests++;
      await route.continue();
    });
    await context.setOffline(false);
    await expect(page).toHaveURL(baseURL + original.replace('lang=id', 'lang=en'));
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
    expect(healthRequests).toBeGreaterThan(0);
    expect(await page.evaluate(() => sessionStorage.getItem('starter:offline-auto-resume'))).toBe(null);
  } finally {
    await context.setOffline(false);
  }
});


test('gateway HTML does not refresh the fallback and one resume attempt cannot cause a loop', async ({ context, page, baseURL }) => {
  const original = scope + 'login?lang=en&from=offline#retry';
  await page.goto(original);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
    .toBe(baseURL + scope + 'sw.js');
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
    let gateway = true;
    let checks = 0;
    await page.route('**/api/v1/health', (route) => {
      checks++;
      return gateway
        ? route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Gateway is active</p>' })
        : route.continue();
    });
    await context.setOffline(false);
    await expect(page.getByRole('status')).toHaveText('Service not responding');
    expect(checks).toBe(3);
    await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();

    // A just-refreshed tab must not navigate again even if the public route still says OK.
    await page.evaluate(() => sessionStorage.setItem('starter:offline-auto-resume', '1'));
    gateway = false;
    await context.setOffline(true);
    await context.setOffline(false);
    await expect(page.getByRole('status')).toHaveText('Connection restored. Try again to continue.');
    await expect(page.getByRole('link', { name: 'Try again' })).toBeVisible();
    expect(checks).toBe(4);
    await page.getByRole('link', { name: 'Try again' }).click();
    await expect(page).toHaveURL(baseURL + original);
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});

test('the scoped public fallback retains a manual link without JavaScript', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.goto(baseURL + scope + 'offline.html');
    await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Try again' })).toHaveAttribute('href', './login?lang=en');
    await expect(page.locator('.offline-controls')).toBeHidden();
  } finally {
    await page.close();
  }
});

test('reconnect reloads an unchanged address with a fragment without an extra click', async ({ context, page, baseURL }) => {
  const target = baseURL + scope + 'login?lang=id#offline-fragment';
  await page.goto(target);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
    .toBe(baseURL + scope + 'sw.js');
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Koneksi internet terputus' })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();
    await expect(page).toHaveURL(target);
  } finally {
    await context.setOffline(false);
  }
});
