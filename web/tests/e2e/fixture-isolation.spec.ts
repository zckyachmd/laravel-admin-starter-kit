import { expect, test, type Page } from '../cross-app-test';

async function openPreferences(page: Page) {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Run with the disposable cross-app fixture.');
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/account?lang=en#account-appearance');
}

test('fixture changes are saved during a test', async ({ page }) => {
  await openPreferences(page);
  await page.getByRole('radio', { name: 'Dark' }).press('Space');
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByText('Preference saved.', { exact: true })).toBeVisible();
});

test('the next test receives the original preferences', async ({ page }) => {
  await openPreferences(page);
  await expect(page.getByRole('radio', { name: 'System' })).toBeChecked();
});
