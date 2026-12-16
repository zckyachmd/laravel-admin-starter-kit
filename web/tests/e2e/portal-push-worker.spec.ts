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
  await page.goto(scope + 'dashboard?lang=id');
  await context.setOffline(true);
  try {
    const result = await page.reload();
    expect(result?.status()).toBe(503);
    expect(result?.fromServiceWorker()).toBe(true);
    expect(result?.headers()['cache-control']).toBe('no-store');
    await expect(page.getByRole('heading', { name: 'Koneksi internet terputus' })).toBeVisible();
    await expect(page.getByText('Browser Fixture Admin')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Buka Portal kembali' })).toHaveAttribute('href', scope + 'login?lang=id');
    await expect(page.locator('script')).toHaveCount(0);
    await expect(page.getByRole('banner')).toHaveCount(1);
    await expect(page.getByRole('contentinfo')).toHaveText('Portal');
    const reopen = page.getByRole('link', { name: 'Buka Portal kembali' });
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
  } finally {
    await context.setOffline(false);
  }
  await page.getByRole('link', { name: 'Buka Portal kembali' }).click();
  await expect(page).toHaveURL(baseURL + scope + 'dashboard?lang=id');
  await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
});
