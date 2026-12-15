import { expect, test } from '@playwright/test';

test('a guest signs in through the React portal and signing out restores access checks', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  await page.goto('/portal/dashboard');
  await expect(page).toHaveURL(/\/portal\/login$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to your account' })).toBeVisible();
  await page.getByLabel('Email address').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1, name: /Browser Fixture Admin/ })).toBeVisible();

  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/login$/);
  await page.goto('/portal/dashboard');
  await expect(page).toHaveURL(/\/portal\/login$/);
});
