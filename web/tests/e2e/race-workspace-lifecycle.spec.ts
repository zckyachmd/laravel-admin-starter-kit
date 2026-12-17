import { expect, test } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';

test('a concurrent active-session response is not interactive sign-in success', async ({ page }) => {
  let attempts = 0;
  await page.route('**/api/v1/auth/login', (route) => {
    attempts++;
    return route.fulfill({ status: 409 });
  });
  await page.goto(prefix + '/login?lang=en');
  await page.getByLabel('Email address or username').fill('fixture-user');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-only-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Another tab already signed in.');
  await expect(page).toHaveURL(/\/login\?lang=en$/);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  expect(attempts).toBe(1);
});

test('a delayed session snapshot does not restore an older account name', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await page.goto(prefix + '/login?lang=en');
  await page.getByLabel('Email address or username').fill('second-browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  await page.goto(prefix + '/account?lang=en#account-profile');
  await expect(page.getByRole('button', { name: 'Edit profile' })).toBeVisible();

  let held = false;
  let release = () => {};
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/v1/auth/session', async (route) => {
    const original = await route.fetch();
    held = true;
    await pending;
    await route.fulfill({ response: original });
  });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  try {
    await expect.poll(() => held).toBe(true);
    await page.getByRole('button', { name: 'Edit profile' }).click();
    await page.getByLabel('Display name', { exact: true }).fill('Updated Fixture Name');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByRole('heading', { name: 'Updated Fixture Name' })).toBeVisible();
    const completed = page.waitForResponse('**/api/v1/auth/session');
    release();
    await completed;
    // Allow the old response handler to commit if it has not been rejected.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(page.getByRole('heading', { name: 'Updated Fixture Name' })).toBeVisible();
  } finally { release(); }
});

test('an authenticated account uses its saved language for a rate-limited theme write', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto(prefix + '/login?lang=en');
  await page.getByLabel('Email address or username').fill('activity-browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  await page.goto(prefix + '/account#account-appearance');
  await page.getByRole('combobox', { name: 'Language' }).click();
  await page.getByRole('option', { name: 'Bahasa Indonesia' }).click();
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  expect(await page.evaluate(() => localStorage.getItem('portal.auth.language'))).toBeNull();

  await page.route('**/api/v1/account/preferences', (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    return route.fulfill({ status: 429, headers: { 'Retry-After': '9' } });
  });
  await page.locator('button.portal-shell-theme').click();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'Terlalu banyak percobaan' })).toHaveCount(1);
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'Too many attempts' })).toHaveCount(0);
});
