import { expect, test, type Page } from '../cross-app-test';

async function capabilities(page: Page, registration: boolean) {
  await page.route('**/api/v1/auth/capabilities', async (route) => {
    await route.fulfill({ json: { data: {
      app_name: 'Starter Kit', portal_prefix: '', password_recovery: 'off', passkey_sign_in: false, ...(registration ? { registration } : {}),
    } } });
  });
}
test('public registration is not offered by default', async ({ page }) => {
  await capabilities(page, false);
  await page.goto('/login?lang=en');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create an account' })).toHaveCount(0);
  await page.goto('/register?lang=en');
  await expect(page.locator('form')).toHaveCount(0);
});
test('registration returns to localized sign-in with one toast on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await capabilities(page, true);
  await page.route('**/api/v1/auth/register', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ name: 'Fixture User', email: 'demo@example.test',
      password: 'fixture-password', password_confirmation: 'fixture-password' });
    await route.fulfill({ status: 202 });
  });
  await page.goto('/login?lang=id');
  await page.getByRole('link', { name: 'Buat akun' }).click();
  await expect(page.getByRole('heading', { name: 'Buat akun' })).toBeVisible();
  await page.getByLabel('Nama lengkap').fill('Fixture User');
  await expect(page.getByLabel('Nama pengguna')).toHaveCount(0);
  await page.getByLabel('Email', { exact: true }).fill('demo@example.test');
  await page.getByLabel('Kata sandi', { exact: true }).fill('fixture-password');
  await page.getByLabel('Konfirmasi kata sandi').fill('other-password');
  await page.getByRole('button', { name: 'Buat akun' }).click();
  const confirmation = page.getByLabel('Konfirmasi kata sandi');
  await expect(confirmation).toBeFocused();
  await expect(confirmation).toHaveAccessibleDescription('Kedua kata sandi harus sama.');
  await page.getByLabel('Konfirmasi kata sandi').fill('fixture-password');
  await page.getByRole('button', { name: 'Buat akun' }).click();
  await expect(page).toHaveURL(/\/login\?lang=id$/);
  await expect(page.getByRole('heading', { name: 'Masuk ke akun', exact: true })).toBeVisible();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'Pendaftaran diterima' });
  await expect(toast).toHaveCount(1);
  await expect(toast).toContainText('Masuk dengan email dan kata sandi Anda.');
  await expect(page.getByRole('heading', { name: 'Pendaftaran diterima' })).toHaveCount(0);
  await expect(page.getByText('Periksa email Anda')).toHaveCount(0);
});
test('verification link is scrubbed and handed to the authenticated pre-access screen', async ({ page }) => {
  await capabilities(page, false);
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status: 403, json: { message: 'Forbidden' } }));
  let confirms = 0;
  await page.route('**/api/v1/auth/registration-email/confirm', async (route) => {
    confirms++;
    expect(route.request().postDataJSON()).toEqual({ token: 'a'.repeat(64) });
    await route.fulfill({ status: 204 });
  });
  await page.goto('/login?lang=en#verify-registration=' + 'a'.repeat(64));
  await expect(page.getByRole('status')).toHaveText('Email verified.');
  await expect(page).toHaveURL(/\/login\?lang=en$/);
  expect(confirms).toBe(1);
});

test('signed-in users can request optional verification without submitting an access request', async ({ page }) => {
  await capabilities(page, false);
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status: 403, json: { message: 'Forbidden' } }));
  await page.route('**/api/v1/auth/access-request', (route) => route.fulfill({
    json: { data: null, can_request_instance: true, can_request_team: false, team_requests: [] },
  }));
  let ready = true;
  let deliveries = 0;
  await page.route('**/api/v1/auth/registration-email', (route) => route.fulfill({
    status: ready ? 204 : 503,
  }));
  await page.route('**/api/v1/auth/registration-email/resend', async (route) => {
    expect(route.request().method()).toBe('POST');
    deliveries++;
    await route.fulfill({ status: 204 });
  });

  await page.goto('/login?lang=id');
  const button = page.getByRole('button', { name: 'Minta email verifikasi (opsional)' });
  await expect(button).toBeVisible();
  expect(deliveries).toBe(0);
  await button.click();
  await expect(page.getByText('Tautan verifikasi diminta.')).toBeVisible();
  expect(deliveries).toBe(1);

  ready = false;
  const statusReady = page.waitForResponse('**/api/v1/auth/registration-email');
  await page.reload();
  expect((await statusReady).status()).toBe(503);
  await expect(button).toHaveCount(0);
  expect(deliveries).toBe(1);
});

test('create account shares the sign-in frame on desktop and fits a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await capabilities(page, true);
  await page.goto('/login?lang=en');
  const intro = page.locator('.auth-content .auth-card .auth-intro');
  await expect(intro).toBeVisible();
  const copy = await intro.textContent();
  const signinWidth = (await page.locator('.auth-card').boundingBox())?.width;
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page.getByRole('heading', { name: 'Create an account' })).toBeVisible();
  expect(await intro.textContent()).toBe(copy);
  await expect(page.locator('.auth-header')).toBeVisible();
  await expect(page.locator('.auth-footer')).toBeVisible();
  await expect(page.locator('.auth--recovery-complete')).toHaveCount(0);
  expect((await page.locator('.auth-card').boundingBox())?.width).toBe(signinWidth);
  await page.setViewportSize({ width: 320, height: 720 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(page.getByRole('button', { name: 'Create an account' })).toBeVisible();
});

test('signup puts allowlisted request validation below the affected fields', async ({ page }) => {
  await capabilities(page, true);
  await page.route('**/api/v1/auth/register', (route) => route.fulfill({ status: 422, json: {
    errors: { email: ['Internal validation message'], password: ['Never render response text'] },
  } }));
  await page.goto('/register?lang=en');
  await page.getByLabel('Full name').fill('Fixture Name');
  const email = page.getByLabel('Email', { exact: true });
  const password = page.getByLabel('Password', { exact: true });
  await email.fill('fixture@example.test');
  await password.fill('fixture-only-password');
  await page.getByLabel('Confirm password', { exact: true }).fill('fixture-only-password');
  await page.getByRole('button', { name: 'Create an account', exact: true }).click();
  await expect(email).toBeFocused();
  await expect(email).toHaveAccessibleDescription('Enter a valid email address.');
  await expect(password).toHaveAccessibleDescription('Check the password requirements.');
  const border = await email.evaluate((input) => getComputedStyle(input).borderTopColor);
  const normal = await page.getByLabel('Full name').evaluate((input) => getComputedStyle(input).borderTopColor);
  expect(border).not.toBe(normal);
  await expect(password.locator('..')).toHaveCSS('border-top-color', border);
  await expect(page.getByText('Internal validation message')).toHaveCount(0);
  await expect(page.getByText('Never render response text')).toHaveCount(0);
  await email.fill('other-fixture@example.test');
  await expect(email).not.toHaveAttribute('aria-invalid', 'true');
  await expect(password).toHaveAttribute('aria-invalid', 'true');
});

test('signup rejects overlapping submissions and a Retry-After cooldown without replay', async ({ page }) => {
  await capabilities(page, true);
  let attempts = 0;
  let release!: () => void;
  const firstResponse = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/v1/auth/register', async (route) => {
    attempts++;
    if (attempts === 1) {
      await firstResponse;
      return route.fulfill({ status: 429, headers: { 'Retry-After': '2' } });
    }
    return route.fulfill({ status: 422, json: { errors: { email: ['Invalid'] } } });
  });
  await page.goto('/register?lang=en');
  await page.getByLabel('Full name').fill('Fixture Name');
  const email = page.getByLabel('Email', { exact: true });
  await email.fill('fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill('fixture-only-password');
  await page.getByLabel('Confirm password', { exact: true }).fill('fixture-only-password');
  const form = page.locator('main form');
  const submit = page.getByRole('button', { name: 'Create an account', exact: true });
  await form.evaluate((element) => {
    // Two submit events in one browser task, before React can commit its busy state.
    for (let i = 0; i < 2; i++) element.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
  });
  await expect.poll(() => attempts).toBe(1);
  await expect(page.getByRole('button', { name: 'Creating account…' })).toBeDisabled();
  await page.keyboard.press('Enter');
  release();
  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toHaveCount(1);
  await expect(toast).toHaveText('Too many attempts. Wait a moment before trying again.');
  await expect(page.locator('main [role=alert]')).toHaveCount(0);
  await expect(submit).toBeDisabled();
  await form.dispatchEvent('submit', { bubbles: true, cancelable: true });
  await expect(submit).toBeEnabled();
  expect(attempts).toBe(1);
  await expect(email).toHaveValue('fixture@example.test');
  await submit.click();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  expect(attempts).toBe(2);
});

test('verification distinguishes temporary errors from an invalid proof without replaying it', async ({ page }) => {
  await capabilities(page, false);
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status: 403 }));
  let confirms = 0;
  await page.route('**/api/v1/auth/registration-email/confirm', (route) => {
    confirms++;
    return route.fulfill({ status: 503 });
  });
  await page.goto('/login?lang=id#verify-registration=' + 'a'.repeat(64));
  await expect(page.getByRole('alert')).toHaveText('Verifikasi belum tersedia. Buka kembali tautan nanti.');
  await expect(page).toHaveURL(/\/login\?lang=id$/);
  expect(confirms).toBe(1);
});

test('sign in honors a same-origin rate limit and sets Fetch to reject redirects', async ({ page }) => {
  await capabilities(page, false);
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (input instanceof Request && input.url.endsWith('/api/v1/auth/login')) {
        document.documentElement.dataset.fixtureLoginRedirectMode = input.redirect;
      }
      return original(input, init);
    };
  });
  let attempts = 0;
  await page.route('**/api/v1/auth/login', (route) => {
    attempts++;
    return route.fulfill({ status: 429, headers: { 'Retry-After': '2' }, json: {} });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill('fixture-only-password');
  const submit = page.getByRole('button', { name: 'Sign in', exact: true });
  await submit.click();
  await expect(page.locator('[data-sonner-toast]')).toContainText('Too many attempts. Wait a moment before trying again.');
  await expect(page.locator('main [role=alert]')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-fixture-login-redirect-mode', 'error');
  await expect(submit).toBeDisabled();
  await expect(submit).toBeEnabled();
  expect(attempts).toBe(1);
});

test('a late signup 429 cannot show a stale toast on the sign-in route', async ({ page }) => {
  await capabilities(page, true);
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/v1/auth/register', async (route) => {
    await waiting;
    await route.fulfill({ status: 429, headers: { 'Retry-After': '2' } });
  });
  try {
    await page.goto('/login?lang=id');
    await page.getByRole('link', { name: 'Buat akun' }).click();
    await page.getByLabel('Nama lengkap').fill('Fixture User');
    await page.getByLabel('Email', { exact: true }).fill('demo@example.test');
    await page.getByLabel('Kata sandi', { exact: true }).fill('fixture-password');
    await page.getByLabel('Konfirmasi kata sandi').fill('fixture-password');
    const started = page.waitForRequest('**/api/v1/auth/register');
    await page.getByRole('button', { name: 'Buat akun' }).click();
    await started;
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();
    const finished = page.waitForResponse('**/api/v1/auth/register');
    release();
    expect((await finished).status()).toBe(429);
    // Check after the response has been processed and both paint opportunities passed.
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  } finally { release(); }
});
