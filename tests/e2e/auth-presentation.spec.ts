import { expect, test } from '@playwright/test';

test('mobile login toggles password and theme without losing the form or submitting', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/portal/login?lang=id');
  const password = page.getByLabel('Kata sandi', { exact: true });
  await expect(password).toHaveAttribute('type', 'password');
  await password.fill('fixture-password-only');
  await page.getByRole('button', { name: 'Tampilkan kata sandi', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Sembunyikan kata sandi', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await expect(password).toHaveValue('fixture-password-only');

  const theme = page.getByRole('button', { name: /^Gunakan tema/ });
  await theme.click();
  await expect(theme).toHaveAttribute('data-auth-theme', /light|dark/);
  await expect(password).toHaveValue('fixture-password-only');
  await expect(page).toHaveURL(/\/portal\/login\?lang=id$/);
  const remember = page.getByRole('checkbox', { name: /Ingat saya/ });
  await expect(remember).toBeVisible();
  await expect(remember).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
