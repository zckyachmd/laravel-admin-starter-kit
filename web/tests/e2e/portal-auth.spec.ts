import { expect, test } from '@playwright/test';

test('a guest signs in through the React portal and signing out restores access checks', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  await page.goto('/dashboard?lang=en');
  await expect(page).toHaveURL(/\/login(?:\?lang=en)?$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to your account' })).toBeVisible();
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?lang=en$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: /, Browser[.]$/ })).toBeVisible();

  async function openProfile() {
    await page.getByRole('button', { name: 'Account menu', exact: true }).click();
    await page.locator('.portal-popover-content', { has: page.getByRole('link', { name: 'Profile', exact: true }) }).getByRole('link', { name: 'Profile', exact: true }).click();
    await expect(page).toHaveURL(/\/account\?lang=en#account-profile$/);
  }
  await openProfile();
  const edit = page.getByRole('button', { name: 'Edit profile' });
  await edit.click();
  const username = page.getByLabel('Username (optional)', { exact: true });
  await username.fill('Browser.Admin');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await expect(page.getByText('browser.admin', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByRole('alertdialog', { name: 'Sign out of Portal?' }).getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/login(?:\?lang=en)?$/);
  await page.getByLabel('Email address or username').fill('BROWSER.ADMIN');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?lang=en$/);
  await openProfile();
  await edit.click();
  await expect(username).toHaveValue('browser.admin');

  const unchanged = page.waitForRequest((request) =>
    request.method() === 'PATCH' && new URL(request.url()).pathname === '/api/v1/account/profile');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  expect((await unchanged).postDataJSON()).not.toHaveProperty('username');
  await expect(page.getByText('Profile saved.', { exact: true })).toBeVisible();

  await edit.click();
  await username.clear();
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await expect(page.getByText('Profile saved.', { exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Users', exact: true }).click();
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'User Directory', exact: true }).click();
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await openProfile();
  await edit.click();
  await expect(username).toHaveValue('');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByRole('alertdialog', { name: 'Sign out of Portal?' }).getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/login(?:\?lang=en)?$/);
  await page.goto('/dashboard?lang=en');
  await expect(page).toHaveURL(/\/login(?:\?lang=en)?$/);
});
