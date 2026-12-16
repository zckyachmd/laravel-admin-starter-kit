import { expect, test } from '@playwright/test';

test('user details keep account status in the header and preserve a filtered return link', async ({ page }) => {
  await page.setViewportSize({ width: 370, height: 800 });
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: 7, name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
    meta: { account_preferences: { locale: 'id', theme: 'system' } },
  } }));
  await page.route('**/api/v1/users/42', (route) => route.fulfill({ json: {
    data: { id: 42, name: 'Nara Lestari', email: 'nara@example.test', username: 'nara', is_disabled: false, is_admin: false, requires_setup: false,
      platform_role: 'app-admin', teams: [{ id: 3, name: 'Operasional' }], security: { email_verified: true, passkey_configured: false, totp_configured: true } },
  } }));
  await page.route('**/api/v1/users/42/security-recovery', (route) => route.fulfill({ json: { data: { can_resend_verification: false } } }));
  await page.goto('/users/42?lang=id&from=q%3DNara');
  await expect(page.getByRole('heading', { name: 'Nara Lestari' })).toBeVisible();
  await expect(page.locator('.user-detail-name').getByText('Aktif', { exact: true })).toBeVisible();
  await expect(page.getByText('Peran aplikasi', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Akses', exact: true }).click();
  await expect(page.getByText('Operasional', { exact: true })).toBeVisible();
  await expect(page.getByText('Peran aplikasi', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Keamanan', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Metode keamanan' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kirim email verifikasi' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Kembali ke Pengguna' })).toHaveAttribute('href', '/users?q=Nara&lang=id');
});
