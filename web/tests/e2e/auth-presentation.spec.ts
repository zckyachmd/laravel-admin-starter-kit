import { expect, test } from '@playwright/test';

test('mobile login toggles password and theme without losing the form or submitting', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login?lang=id');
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
  await expect(page).toHaveURL(/\/login\?lang=id$/);
  const remember = page.getByRole('checkbox', { name: /Ingat saya/ });
  await expect(remember).toBeVisible();
  await expect(remember).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('the password eye has no hover box and retains keyboard focus', async ({ page }) => {
  await page.goto('/login?lang=en');
  const password = page.getByLabel('Password', { exact: true });
  const toggle = page.getByRole('button', { name: 'Show password', exact: true });
  await toggle.hover();
  await expect(toggle).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(toggle).toHaveCSS('border-top-width', '0px');
  await password.focus();
  await page.keyboard.press('Tab');
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Space');
  await expect(password).toHaveAttribute('type', 'text');
});
