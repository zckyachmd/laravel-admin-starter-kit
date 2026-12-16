import { expect, test } from '@playwright/test';

test('a topbar theme change preserves unsaved preferences and is not undone when they are saved', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/account?lang=en#account-appearance');
  const zone = page.getByRole('button', { name: /^Time zone:/ });
  await zone.click();
  const picker = page.getByRole('dialog', { name: 'Choose a time zone' });
  await picker.getByRole('searchbox').fill('Jakarta');
  await picker.getByRole('radio', { name: /Jakarta/ }).check();
  await picker.getByRole('button', { name: 'Use this time zone' }).click();
  await expect(zone).toHaveText('Asia/Jakarta');

  const theme = page.locator('button.portal-shell-theme');
  const updatedTheme = page.waitForResponse((response) => response.request().method() === 'PUT'
    && response.url().endsWith('/api/v1/account/preferences'));
  await theme.click();
  expect((await updatedTheme).ok()).toBe(true);
  await expect(page.locator('input[name=theme][value=dark]')).toBeChecked();
  await expect(zone).toHaveText('Asia/Jakarta');

  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Preference saved.' })).toBeVisible();
  await page.reload();
  await expect(zone).toHaveText('Asia/Jakarta');
  await expect(page.locator('html')).toHaveAttribute('data-portal-theme', 'dark');
});
