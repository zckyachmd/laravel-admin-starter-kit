import { expect, test } from '@playwright/test';

test('committed Portal modules log visits and the Activity page displays them without tracking itself', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');

  const visitRequests: unknown[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/v1/activity/visits') visitRequests.push(request.postDataJSON());
  });

  await page.goto('/login?lang=en');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  expect(visitRequests).toHaveLength(0);
  const dashboardVisit = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/activity/visits'
    && response.request().postDataJSON()?.module === 'dashboard');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  expect((await dashboardVisit).status()).toBe(204);

  const settingsVisit = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/activity/visits'
    && response.request().postDataJSON()?.module === 'settings');
  await page.getByRole('link', { name: 'Portal settings', exact: true }).click();
  expect((await settingsVisit).status()).toBe(204);

  await page.getByRole('link', { name: 'Activity', exact: true }).click();
  await expect(page).toHaveURL(/\/activity(?:[?#]|$)/);
  await expect(page.getByRole('heading', { level: 1, name: 'Activity', exact: true })).toBeVisible();
  const table = page.getByRole('table', { name: 'Activity' });
  await expect(table.getByRole('row').filter({ hasText: 'Visited a module' }).filter({ hasText: 'Dashboard' }).first()).toBeVisible();
  await expect(table.getByRole('row').filter({ hasText: 'Visited a module' }).filter({ hasText: 'Settings' }).first()).toBeVisible();
  expect(visitRequests).toEqual([{ module: 'dashboard' }, { module: 'settings' }]);
});
