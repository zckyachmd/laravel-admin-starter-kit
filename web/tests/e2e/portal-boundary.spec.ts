import { expect, test } from '@playwright/test';

const json = { Accept: 'application/json' };

test('the static portal supports direct navigation and refresh without granting API access', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  const root = await page.request.get('/?lang=id', { maxRedirects: 0 });
  expect(root.status()).toBe(302);
  expect(root.headers().location).toBe('/login?lang=id');
  expect((await page.request.get('/portal/users')).status()).toBe(404);
  expect((await page.request.get('/unregistered')).status()).toBe(404);

  // The host serves a generic document for a cold deep link; React owns its redirect.
  const document = await page.goto('/users');
  expect(document?.status()).toBe(200);
  expect(document?.headers()['content-type']).toContain('text/html');
  await expect(page).toHaveURL(/\/login$/);
  const guest = await page.request.get('/api/v1/users', { headers: json });
  expect(guest.status()).toBe(401);
  expect(guest.headers()['content-type']).toContain('application/json');

  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/users');
  await expect(page.getByRole('button', { name: 'Role access', exact: true })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/users$/);
  await expect(page.getByRole('button', { name: 'Role access', exact: true })).toBeVisible();

  const missingApi = await page.request.get('/api/v1/nonexistent-route', { headers: json });
  expect(missingApi.status()).toBe(404);
  expect(missingApi.headers()['content-type']).toContain('application/json');
  const missingAsset = await page.request.get('/portal-assets/assets/nonexistent.js');
  expect(missingAsset.status()).toBe(404);
});

test('the client fallback uses the error layout without changing the server 404', async ({ page }) => {
  await page.goto('/login?lang=en');
  await expect(page.locator('.auth main')).toBeVisible();
  await page.evaluate(() => {
    window.history.pushState(null, '', '/unregistered?lang=en');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  const error = page.locator('.error-layout');
  await expect(error.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(error).toHaveAttribute('lang', 'en');
  await expect(page.locator('.auth, .portal-workspace')).toHaveCount(0);
  expect((await page.request.get('/unregistered')).status()).toBe(404);
});
