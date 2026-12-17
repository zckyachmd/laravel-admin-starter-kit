import { expect, test } from '../cross-app-test';

for (const width of [1440, 390]) {
  test(`directory does not present unknown presence as offline at ${width}px`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw Error('Use the disposable cross-app fixture.');
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/login?lang=en');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto('/users?lang=en');
    await expect(page.locator('.users-avatar').first()).toBeVisible();
    await expect(page.locator('.users-avatar [data-presence]')).toHaveCount(0);
    await expect(page.getByRole('img', { name: /^(online|idle|offline)$/i })).toHaveCount(0);
  });
}
