import { expect, test } from '@playwright/test';

test('the compact language disclosure works by keyboard without remounting sign-in', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/portal/login');
  await page.getByLabel('Email address or username').fill('fixture-user');
  const trigger = page.getByRole('button', { name: 'Language: English' });
  await expect(trigger).toHaveText('');
  await expect(trigger.locator('svg')).toHaveCount(1);

  await trigger.press('ArrowDown');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const english = page.getByRole('button', { name: 'English', exact: true });
  await expect(english).toBeFocused();
  await english.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  await trigger.press('Enter');
  await english.press('ArrowDown');
  const indonesian = page.getByRole('button', { name: 'Bahasa Indonesia', exact: true });
  await expect(indonesian).toBeFocused();
  await indonesian.press('Enter');
  await expect(page).toHaveURL(/\/portal\/login\?lang=id$/);
  await expect(page.getByRole('button', { name: 'Bahasa: Bahasa Indonesia' })).toBeFocused();
  await expect(page.getByLabel('Alamat email atau nama pengguna')).toHaveValue('fixture-user');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  const theme = page.getByRole('button', { name: /^Gunakan tema/ });
  await theme.click();
  await expect(theme).toHaveAttribute('data-auth-theme', /light|dark/);
  await expect(page.getByRole('button', { name: 'Bahasa: Bahasa Indonesia' })).toHaveAttribute('aria-expanded', 'false');
});

test('reset language changes keep hidden recovery context in memory, not navigation URLs', async ({ page }) => {
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({
    json: { data: { portal_prefix: 'portal', password_recovery: 'email', passkey_sign_in: false, member_invitation: false } },
  }));
  await page.route('**/api/v1/auth/reset-password', (route) => route.fulfill({ status: 204 }));

  const email = 'fixture@example.test';
  const token = 'synthetic-recovery-fixture';
  await page.goto(`/portal/reset-password#email=${encodeURIComponent(email)}&token=${token}`);
  await expect(page).toHaveURL(/\/portal\/reset-password$/);
  await page.getByLabel('New password', { exact: true }).fill('synthetic-test-password');
  await page.getByRole('button', { name: 'Language: English' }).click();
  await page.getByRole('button', { name: 'Bahasa Indonesia', exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/reset-password\?lang=id$/);
  await expect(page.getByLabel('Kata sandi baru', { exact: true })).toHaveValue('synthetic-test-password');
  await page.getByLabel('Konfirmasi kata sandi baru', { exact: true }).fill('synthetic-test-password');
  const submission = page.waitForRequest('**/api/v1/auth/reset-password');
  await page.getByRole('button', { name: 'Simpan kata sandi' }).click();
  expect((await submission).postDataJSON()).toMatchObject({ email, token });
  await expect(page.getByRole('heading', { name: 'Kata sandi telah diatur ulang' })).toBeVisible();
});
