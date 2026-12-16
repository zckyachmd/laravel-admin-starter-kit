import { expect, test, type Page } from '@playwright/test';

async function enableRecovery(page: Page, recovery: 'email' | 'preview') {
  // Exercise browser rendering and form behavior without sending email or altering fixture users.
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({ json: {
    data: { portal_prefix: '', password_recovery: recovery, passkey_sign_in: false },
  } }));
}

test('a guest requests a reset and gets neutral preview confirmation', async ({ page }) => {
  await enableRecovery(page, 'preview');
  await page.route('**/api/v1/auth/forgot-password', (route) => route.fulfill({ status: 202, json: {} }));
  await page.goto('/forgot-password?lang=id');
  await expect(page.getByRole('heading', { level: 1, name: 'Lupa kata sandi?' })).toBeVisible();
  await page.getByLabel('Alamat email', { exact: true }).fill('not-a-real-user@example.test');
  await page.getByRole('button', { name: 'Kirim tautan pemulihan' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Periksa kotak masuk pratinjau' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Tidak ada email yang dikirim.');
  await expect(page.getByLabel('Alamat email', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Kembali ke halaman masuk' })).toBeFocused();
});

test('a recovery request accepted for email delivery stays neutral', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await enableRecovery(page, 'email');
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
  await enableRecovery(page, 'email');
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
