import { expect, test, type Page } from '../cross-app-test';

async function enableRecovery(page: Page) {
  // Exercise browser rendering and form behavior without sending email or altering fixture users.
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({ json: {
    data: { portal_prefix: '', password_recovery: 'email', passkey_sign_in: false },
  } }));
}

test('a recovery request accepted for email delivery stays neutral', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await enableRecovery(page);
  await page.route('**/api/v1/auth/forgot-password', (route) => route.fulfill({ status: 202, json: {} }));
  await page.goto('/forgot-password?lang=id');
  await page.getByLabel('Alamat email', { exact: true }).fill('not-a-real-user@example.test');
  await page.getByRole('button', { name: 'Kirim tautan pemulihan' }).click();
  await expect(page.getByRole('status')).toHaveText('Jika akun dengan alamat tersebut terdaftar, kami akan mengirim tautan pengaturan ulang kata sandi.');
  await expect(page.locator('.auth-body .ui-alert')).toHaveCount(0);
  await expect(page.locator('.auth-recovery-result-heading').getByRole('heading', { name: 'Cek email Anda' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kembali ke halaman masuk' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Kembali ke halaman masuk' })).toBeFocused();
  await expect(page.locator('.auth-recovery-confirm-icon')).toHaveAttribute('data-recovery-mode', 'request');
  if (process.env.AUTH_CAPTURE_DIR) await page.screenshot({ path: `${process.env.AUTH_CAPTURE_DIR}/recovery-request-id-390-dark.png` });
  await page.getByRole('button', { name: 'Gunakan email lain' }).click();
  const email = page.getByLabel('Alamat email', { exact: true });
  await expect(email).toBeFocused();
  await expect(email).toHaveValue('');
});

test('reset hides link material, offers field-level feedback and lets expired links request a replacement', async ({ page }) => {
  await enableRecovery(page);
  await page.route('**/api/v1/auth/reset-password', (route) => route.fulfill({ status: 422, json: { message: 'Invalid reset link.' } }));
  await page.goto('/reset-password#email=placeholder%40example.test&token=synthetic-fixture-only');
  await expect(page).toHaveURL(/\/reset-password$/);
  const password = page.getByLabel('New password', { exact: true });
  const confirmation = page.getByLabel('Confirm new password', { exact: true });
  await password.fill('1234567');
  await confirmation.fill('1234567');
  await page.getByRole('button', { name: 'Reset password', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Use at least 8 characters.');
  await expect(password).toBeFocused();
  await confirmation.clear();
  await password.fill('fixture-only-long-password');
  await page.getByRole('button', { name: 'Show password', exact: true }).first().click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(confirmation).toHaveAttribute('type', 'password');
  await confirmation.fill('does-not-match');
  await page.getByRole('button', { name: 'Reset password', exact: true }).click();
  await expect(confirmation).toBeFocused();
  await expect(confirmation).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('alert')).toHaveText('The passwords must match.');
  await confirmation.fill('fixture-only-long-password');
  await page.getByRole('button', { name: 'Reset password', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'This link can’t be used' })).toBeVisible();
  await expect(password).toHaveCount(0);
  const requestNewLink = page.getByRole('button', { name: 'Request a new link' });
  await expect(requestNewLink).toBeFocused();
  await requestNewLink.click();
  await expect(page).toHaveURL(/\/forgot-password$/);
});

for (const scenario of [
  { locale: 'en', password: 'New password', confirmation: 'Confirm new password', submit: 'Reset password',
    error: 'Choose a password different from your current password.', success: 'Password updated' },
  { locale: 'id', password: 'Kata sandi baru', confirmation: 'Konfirmasi kata sandi baru', submit: 'Simpan kata sandi',
    error: 'Pilih kata sandi yang berbeda dari kata sandi saat ini.', success: 'Kata sandi diperbarui' },
] as const) {
  test(`a reused password keeps the reset link and points to the password field (${scenario.locale})`, async ({ page }) => {
    await enableRecovery(page);
    const email = 'fixture@example.test';
    const token = 'only-a-disposable-reset-fixture';
    let requests = 0;
    await page.route('**/api/v1/auth/reset-password', (route) => {
      requests++;
      expect(route.request().postDataJSON()).toMatchObject({ email, token });
      return requests === 1
        ? route.fulfill({ status: 422, json: { errors: { password_reused: ['Ignored backend wording'] } } })
        : route.fulfill({ status: 204 });
    });
    await page.goto(`/reset-password?lang=${scenario.locale}#email=${encodeURIComponent(email)}&token=${token}`);
    const password = page.getByLabel(scenario.password, { exact: true });
    const confirmation = page.getByLabel(scenario.confirmation, { exact: true });
    const submit = page.getByRole('button', { name: scenario.submit, exact: true });
    await password.fill('synthetic-old-password');
    await confirmation.fill('synthetic-old-password');
    await submit.click();
    await expect(password).toBeFocused();
    await expect(password).toHaveAccessibleDescription(scenario.error);
    expect(requests).toBe(1);
    await password.fill('synthetic-replacement-password');
    await confirmation.fill('synthetic-replacement-password');
    await submit.click();
    await expect(page.getByRole('heading', { name: scenario.success })).toBeVisible();
    expect(requests).toBe(2);
  });
}

test('recovery marks a 422 input inline but shows a 429 only in Sonner', async ({ page }) => {
  await enableRecovery(page);
  let requests = 0;
  await page.route('**/api/v1/auth/forgot-password', (route) => {
    requests++;
    return route.fulfill({ status: requests === 1 ? 422 : 429, headers: { 'Retry-After': '2' }, json: {} });
  });
  await page.goto('/forgot-password?lang=id');
  const email = page.getByRole('textbox', { name: 'Alamat email', exact: true });
  const submit = page.getByRole('button', { name: 'Kirim tautan pemulihan' });
  await email.fill('fixture@example.test');
  await submit.click();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(email).toBeFocused();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);

  await submit.click();
  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toBeVisible();
  await expect(toast).toHaveText('Terlalu banyak percobaan. Tunggu sebentar sebelum mencoba lagi.');
  await page.screenshot({ path: test.info().outputPath('auth-rate-limit-id.png'), animations: 'disabled' });
  await expect(page.locator('main [role=alert]')).toHaveCount(0);
  await expect(email).not.toHaveAttribute('aria-invalid', 'true');
  await expect(email).toHaveValue('fixture@example.test');
  await expect(submit).toBeDisabled();
  await expect(submit).toBeEnabled();
  expect(requests).toBe(2);
});
