import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';

test('cold navigation renders the error view without replacing API or asset 404s', async ({ page }) => {
  const response = await page.goto(prefix + '/unregistered?lang=id');
  expect(response?.status()).toBe(404);
  expect(response?.headers()['x-robots-tag']).toContain('noindex');
  await expect(page.locator('.error-layout').getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.error-layout')).toHaveAttribute('lang', 'id');

  const api = await page.request.get('/api/v1/nonexistent-route', { headers: { Accept: 'application/json' } });
  expect(api.status()).toBe(404);
  expect(api.headers()['content-type']).toContain('application/json');
  const asset = await page.request.get('/portal-assets/missing.css', { headers: { Accept: 'text/html' } });
  expect(asset.status()).toBe(404);
  expect(await asset.text()).not.toContain('id="root"');
});

test('cold user detail honors the portal prefix and document status', async ({ page }) => {
  const requestDocument = (path: string) => page.request.get(path, {
    headers: { Accept: 'text/html' },
    maxRedirects: 0,
  });

  for (const id of ['7', String(Number.MAX_SAFE_INTEGER)]) {
    expect((await requestDocument(prefix + '/users/' + id)).status()).toBe(200);
  }
  for (const id of ['0', '07', '9007199254740992', '99999999999999999']) {
    expect((await requestDocument(prefix + '/users/' + id)).status()).toBe(404);
  }
  for (const path of prefix ? ['/', prefix, prefix + '/'] : ['/']) {
    const entry = await requestDocument(path + '?lang=id');
    expect(entry.status()).toBe(302);
    expect(entry.headers().location).toBe(prefix + '/login?lang=id');
  }
  if (prefix) {
    const outside = await page.goto(`/users/${fixtureId(7)}?lang=id`);
    expect(outside?.status()).toBe(404);
    await expect(page.locator('.error-layout').getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/users\/7\?lang=id$/);
  }
});


test('controlled Chrome reloads a user-detail deep link offline without changing the URL', async ({ page, context }) => {
  await page.goto(prefix + '/login?lang=id');
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe('activated');
  await context.setOffline(true);

  const path = prefix + `/users/${fixtureId(7)}?lang=id`;
  const response = await page.goto(path);
  expect(response?.status()).toBe(503);
  await expect(page.locator('html')).toHaveAttribute('data-offline-fallback', 'controlled');
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  await expect(page).toHaveTitle(/^Koneksi terputus(?: · .+)?$/);
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(path);
});
