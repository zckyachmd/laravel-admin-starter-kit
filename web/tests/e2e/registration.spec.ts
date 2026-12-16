import { expect, test, type Page } from '@playwright/test';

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
test('registration gives a compact localized sign-in next step on a narrow phone', async ({ page }) => {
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
  await expect(page.getByRole('alert')).toContainText('Konfirmasi kata sandi tidak cocok.');
  await page.getByLabel('Konfirmasi kata sandi').fill('fixture-password');
  await page.getByRole('button', { name: 'Buat akun' }).click();
  await expect(page.getByRole('heading', { name: 'Pendaftaran diterima' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Masuk dengan email dan kata sandi Anda.');
  await expect(page.getByText('Periksa email Anda')).toHaveCount(0);
  const body = await page.locator('.auth-body').boundingBox();
  const action = await page.getByRole('link', { name: 'Masuk' }).boundingBox();
  expect(body).not.toBeNull();
  expect(action).not.toBeNull();
  if (body && action) {
    expect(body.height).toBeLessThan(240);
    expect(Math.abs(body.x + body.width / 2 - (action.x + action.width / 2))).toBeLessThan(2);
  }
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
