import { expect, test } from '../cross-app-test';

test('confirmed language reaches the document, dialogs and toast announcements without a URL override', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  // The guest's language remains English. The workspace uses the confirmed account setting.
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    if (payload.meta?.account_preferences) payload.meta.account_preferences.locale = 'id';
    await route.fulfill({ response, json: payload });
  });
  await page.goto('/account#account-security');
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  await expect(page.getByRole('region', { name: /^Pesan/ })).toBeAttached();
  await page.getByRole('button', { name: 'Ubah kata sandi', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Ubah kata sandi', exact: true });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((element) => element.closest('[lang]')?.getAttribute('lang'))).toBe('id');
  await page.goto('/account?lang=en#account-security');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('region', { name: /^Messages/ })).toBeAttached();
  await page.unrouteAll({ behavior: 'wait' });
});
