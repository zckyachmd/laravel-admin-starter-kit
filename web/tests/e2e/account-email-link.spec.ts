import { expect, test } from '@playwright/test';

test('a signed-out mailbox proof is scrubbed before navigation and cannot auto-confirm', async ({ page }) => {
  const token = 'e'.repeat(64);
  let requests = 0;
  await page.route('**/api/v1/account/email/**', async (route) => {
    requests++;
    await route.fulfill({ status: 500 });
  });
  await page.goto(`/account?section=profile&lang=en#verify-email=${token}`);
  await expect(page).toHaveURL(/\/account\?section=profile&lang=en$/);
  await expect(page.getByRole('heading', { name: 'Confirm email address' })).toBeVisible();
  await expect(page.getByText('Sign in with the original account', { exact: false })).toBeVisible();
  expect(requests).toBe(0);
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?lang=en$/);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]))).not.toContain(token);
  expect(requests).toBe(0);
});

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
