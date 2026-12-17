import { expect, test } from '../cross-app-test';

for (const state of ['guest', 'signed-in', 'signed-in-id', 'wrong-account', 'malformed'] as const) {
  test(`opening an email verification link verifies once after sign-in (${state})`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Run with the disposable cross-app fixture.');
    const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';
    const id = state === 'signed-in-id';
    const locale = id ? 'id' : 'en';
    if (id) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: 'dark' });
    }
    const token = 'e'.repeat(64);
    const actualProof = state === 'malformed' ? 'not-a-proof' : token;
    const email = state === 'wrong-account' ? 'second-browser-fixture@example.test' : 'browser-fixture@example.test';
    let requests = 0;
    let verified = false;
    await page.route('**/api/v1/account/email', (route) => route.fulfill({ json: { data: {
      email, status: verified ? 'verified' : 'unverified', pending_email: null, pending_expired: false, can_deliver: true,
    } } }));
    await page.route('**/api/v1/account/email/confirm', async (route) => {
      requests++;
      expect(route.request().method()).toBe('POST');
      expect(route.request().headers()['x-expected-account']).toMatch(/^\d+$/);
      expect(route.request().headers()['x-xsrf-token']).toBeTruthy();
      expect(route.request().postDataJSON()).toEqual({ token });
      verified = state !== 'wrong-account';
      await route.fulfill(verified ? { status: 204 } : { status: 422, json: { message: 'Invalid proof' } });
    });
    async function login() {
      await page.getByLabel(id ? 'Alamat email atau nama pengguna' : 'Email address or username').fill(email);
      await page.getByLabel(id ? 'Kata sandi' : 'Password', { exact: true }).fill(password!);
      await page.getByRole('button', { name: id ? 'Masuk' : 'Sign in', exact: true }).click();
    }
    if (state !== 'guest') {
      await page.goto(prefix + '/login?lang=' + locale);
      await login();
      await expect(page).toHaveURL(/\/dashboard/);
    }
    await page.goto(`${prefix}/account?section=profile&lang=${locale}#verify-email=${actualProof}`);
    if (state === 'guest') {
      await expect(page).toHaveURL(/\/login\?lang=en$/);
      expect(requests).toBe(0);
      await login();
    }
    await expect(page).toHaveURL(/\/account(?:\?|$)/);
    const panel = page.getByRole('region', { name: id ? 'Alamat email' : 'Email address', exact: true });
    const success = page.locator('.portal-account-page > [data-slot="alert"]');
    if (state === 'wrong-account' || state === 'malformed') {
      await expect(panel.getByRole('alert')).toHaveText(
        'This link is invalid, expired, or for another account. Sign in with the account that requested it or request a new link.',
      );
      await expect(success).toHaveCount(0);
    } else {
      const title = id ? 'Email terverifikasi.' : 'Email verified.';
      await expect(success).toHaveAttribute('role', 'status');
      await expect(success.locator('[data-slot="alert-title"]')).toHaveText(title);
      await expect(success.locator('[data-slot="alert-description"]')).toBeVisible();
      await expect(page.getByText(title, { exact: true })).toHaveCount(1);
      await expect(panel.getByRole('alert')).toHaveCount(0);
      const capture = process.env.ACCOUNT_TOAST_CAPTURE_DIR;
      if (capture) await page.screenshot({ path: `${capture}/account-email-success-${locale}.png` });
    }
    expect(page.url()).not.toContain('verify-email');
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]))).not.toContain(actualProof);
    await expect(page.getByRole('button', { name: 'Confirm email address' })).toHaveCount(0);
    expect(requests).toBe(state === 'malformed' ? 0 : 1);
    await page.reload();
    await expect(panel.getByText(email, { exact: true })).toBeVisible();
    await expect(success).toHaveCount(0);
    expect(requests).toBe(state === 'malformed' ? 0 : 1);
  });
}

test('the change-email dialog uses matching, visible fields on mobile', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Run with the disposable cross-app fixture.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  let releaseEmail: () => void = () => {};
  const checkEmail = new Promise<void>((resolve) => { releaseEmail = resolve; });
  await page.route('**/api/v1/account/email', async (route) => {
    await checkEmail;
    await route.fulfill({ json: { data: {
      email: 'browser-fixture@example.test', status: 'unverified', pending_email: null, pending_expired: false, can_deliver: true,
    } } });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  await page.goto('/account?lang=en#account-appearance');
  try {
    await page.getByRole('navigation', { name: 'Account settings' }).getByRole('link', { name: 'Profile' }).click();
    const emailSection = page.locator('.account-email');
    await expect(emailSection.getByText('browser-fixture@example.test', { exact: true })).toBeVisible();
    await expect(emailSection.getByRole('status')).toHaveText('Checking email status…');
    await expect(emailSection.locator('[data-slot=skeleton]')).toHaveCount(0);
    await expect(emailSection.getByRole('button', { name: 'Change email' })).toHaveCount(0);
  } finally {
    releaseEmail();
  }
  await expect(page.locator('.account-email-row').getByRole('button', { name: 'Verify email' })).toBeVisible();
  await expect(page.locator('.account-profile-intro').getByRole('img')).toHaveCount(0);
  await expect(page.locator('.account-email-row').getByText('Unverified', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Change email' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change email' });
  const email = dialog.getByRole('textbox', { name: 'New email address' });
  await expect(email).toBeVisible();
  expect((await email.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  expect((await email.boundingBox())?.width).toBeGreaterThan(250);
  await expect(email).toHaveCSS('border-top-width', '1px');
  await expect(dialog.getByRole('button', { name: 'Send verification link' })).toBeVisible();
  const capture = process.env.ACCOUNT_TOAST_CAPTURE_DIR;
  if (capture) await page.screenshot({ path: `${capture}/after-email-change-390.png`, animations: 'disabled' });
  let requests = 0;
  await page.route('**/api/v1/account/email/request', async (route) => {
    requests++;
    await route.fulfill({ status: 409 });
  });
  await email.fill('BROWSER-FIXTURE@EXAMPLE.TEST');
  await dialog.getByLabel('Current password', { exact: true }).fill(password);
  await dialog.getByRole('button', { name: 'Send verification link' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('This is already your current email address.');
  await expect(email).toBeFocused();
  expect(requests).toBe(0);

});

test('change email stays discoverable when delivery is unavailable', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Run with the disposable cross-app fixture.');
  await page.route('**/api/v1/account/email', (route) => route.fulfill({ json: { data: {
    email: 'browser-fixture@example.test', status: 'verified', pending_email: null, pending_expired: false, can_deliver: false,
  } } }));
  await page.goto('/login?lang=id');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.locator('button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
  await page.goto('/account?lang=id#account-profile');
  const unavailable = page.getByText('Tautan verifikasi belum bisa dikirim.', { exact: false });
  await expect(unavailable).toHaveCount(0);
  await page.getByRole('button', { name: 'Ganti email', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ganti email' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Tautan verifikasi belum bisa dikirim.', { exact: false })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Kirim tautan verifikasi' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Tutup', exact: true }).last().click();
  await expect(dialog).toHaveCount(0);
});

for (const scenario of [
  { locale: 'en', label: 'Email address', dashboard: 'Dashboard', action: 'Resend link', title: 'Verify email',
    message: 'Verification link requested.', error: 'Email delivery is unavailable.', target: 'browser-fixture@example.test' },
  { locale: 'id', label: 'Alamat email', dashboard: 'Dasbor', action: 'Kirim ulang tautan', title: 'Menunggu verifikasi',
    message: 'Permintaan tautan verifikasi diterima.', error: 'Pengiriman email tidak tersedia.', target: 'new-address@example.test' },
] as const) {
  test(`email resend gives scoped modal errors and one accepted-request toast (${scenario.locale})`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Run with the disposable cross-app fixture.');
    const current = 'browser-fixture@example.test';
    let sends = 0;
    await page.route('**/api/v1/account/email', (route) => route.fulfill({ json: { data: {
      email: current, status: 'pending', pending_email: scenario.target, pending_expired: false, can_deliver: true,
    } } }));
    await page.route('**/api/v1/account/email/resend', (route) => {
      sends++;
      return sends === 1
        ? route.fulfill({ status: 503, json: { message: 'Unavailable' } })
        : route.fulfill({ status: 204 });
    });
    await page.goto(`/login?lang=${scenario.locale}`);
    await page.locator('[name=identifier]').fill(current);
    await page.locator('[name=password]').fill(password);
    await page.locator('button[type=submit]').click();
    await expect(page.getByRole('heading', { name: scenario.dashboard, exact: true })).toBeVisible();
    await page.goto(`/account?lang=${scenario.locale}#account-profile`);
    const card = page.getByRole('region', { name: scenario.label, exact: true });
    await expect(card.getByText(current, { exact: true })).toHaveCount(1);
    await expect(card.getByRole('alert')).toHaveCount(0);
    if (scenario.target !== current) await expect(card.getByText(scenario.target, { exact: true })).toHaveCount(0);
    await card.getByRole('button', { name: scenario.action, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: scenario.title, exact: true });
    await expect(dialog.getByText(scenario.target, { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: scenario.action, exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText(scenario.error);
    await expect(page.getByText(scenario.message, { exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: scenario.action, exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('[data-sonner-toast]').getByText(scenario.message, { exact: true })).toHaveCount(1);
    await expect(card.getByRole('alert')).toHaveCount(0);
    expect(sends).toBe(2);
  });
}

test('change email distinguishes server field validation from the current password check', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Run with the disposable cross-app fixture.');
  const email = 'browser-fixture@example.test';
  let requests = 0;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.route('**/api/v1/account/email', (route) => route.fulfill({ json: { data: {
    email, status: 'verified', pending_email: null, pending_expired: false, can_deliver: true,
  } } }));
  await page.route('**/api/v1/account/email/request', (route) => {
    requests++;
    return route.fulfill({ status: 422, json: requests === 1
      ? { errors: { email: ['Raw server error'] } } : { message: 'Raw password verification error' } });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  await page.goto('/account?lang=en#account-profile');
  await page.getByRole('button', { name: 'Change email' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change email' });
  const target = dialog.getByLabel('New email address');
  const proof = dialog.getByLabel('Current password', { exact: true });
  await target.fill('new-fixture@example.test');
  await proof.fill('fixture-only-password');
  const request = dialog.getByRole('button', { name: 'Send verification link' });
  await request.click();
  await expect(target).toBeFocused();
  await expect(target).toHaveAccessibleDescription('Use a different email address that is available.');
  const red = await target.evaluate((input) => getComputedStyle(input).borderTopColor);
  await expect(proof.locator('..')).not.toHaveCSS('border-top-color', red);
  await target.fill('other-fixture@example.test');
  await proof.fill('fixture-only-password');
  await request.click();
  await expect(proof).toBeFocused();
  await expect(proof).toHaveAccessibleDescription('Could not verify the password. Check it and try again.');
  await expect(proof.locator('..')).toHaveCSS('border-top-color', red);
  await expect(dialog.getByText('Raw server error')).toHaveCount(0);
  await expect(dialog.getByText('Raw password verification error')).toHaveCount(0);
  await expect(proof).toBeEmpty();
});
