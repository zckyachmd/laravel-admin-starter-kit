import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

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
  await expect(page.getByRole('heading', { name: 'User Directory', exact: true })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/users$/);
  await expect(page.getByRole('heading', { name: 'User Directory', exact: true })).toBeVisible();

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
  await expect(error.getByRole('heading', { name: 'Page not found', level: 1 })).toBeVisible();
  await expect(error).toHaveAttribute('lang', 'en');
  const capture = process.env.PORTAL_CONNECTION_CAPTURE_DIR;
  if (capture) await page.screenshot({ path: `${capture}/error-not-found-en.png`, animations: 'disabled' });
  await expect(page.locator('.auth, .portal-workspace')).toHaveCount(0);
  expect((await page.request.get('/unregistered')).status()).toBe(404);
  await error.getByRole('link', { name: 'Back to start' }).click();
  await expect(page).toHaveURL(/\/login\?lang=en$/);
  await expect(page.locator('.auth main')).toBeVisible();
});

test('the router render fallback shows a safe error and retries only after activation', async ({ page }) => {
  let broken = true;
  let sessionReads = 0;
  await page.route('**/api/v1/auth/session', (route) => {
    sessionReads++;
    const identity = { id: fixtureId(42), name: 'Test Admin', email: 'runtime-fixture@example.test' };
    return route.fulfill({ json: { data: broken
      ? { ...identity, active_team_name: { fixture: 'internal-runtime-fixture-marker' } } : identity,
      meta: { account_preferences: { locale: 'id', theme: 'system' } } } });
  });
  await page.goto('/dashboard?lang=id');
  const error = page.locator('.error-layout');
  await expect(error.getByRole('heading', { name: 'Terjadi kendala' })).toBeVisible();
  await expect(error).not.toContainText(/TypeError|internal-runtime-fixture-marker|\.trim/);
  const capture = process.env.PORTAL_CONNECTION_CAPTURE_DIR;
  if (capture) await page.screenshot({ path: `${capture}/error-runtime-id.png`, animations: 'disabled' });
  const beforeRetry = sessionReads;
  const retry = error.getByRole('button', { name: 'Coba lagi' });
  await retry.focus();
  await expect(retry).toBeFocused();
  expect(sessionReads).toBe(beforeRetry);
  broken = false;
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
  expect(sessionReads).toBeGreaterThan(beforeRetry);
});
