import { expect, test } from '@playwright/test';

test('confirmed logout updates a background tab without WebSocket or refresh', async ({ context, page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await context.routeWebSocket('**/*', (socket) => socket.close());
  const sibling = await context.newPage();
  await sibling.addInitScript(() => {
    // Make an accidental focus or visibility change unable to revalidate the workspace.
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await sibling.goto('/dashboard?lang=en');
  await expect(sibling.getByRole('button', { name: 'Account menu' })).toBeVisible();
  const navigationStart = await sibling.evaluate(() => performance.timeOrigin);

  // A storage hint alone must not sign either tab out.
  const verifiedHint = sibling.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/auth/session');
  await page.evaluate(() => localStorage.setItem('portal.auth.logout', 'test-hint'));
  expect((await verifiedHint).status()).toBe(200);
  await expect(sibling.getByRole('button', { name: 'Account menu' })).toBeVisible();

  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('group', { name: 'Account menu' }).getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(sibling).toHaveURL(/\/login/);
  expect(await sibling.evaluate(() => performance.timeOrigin)).toBe(navigationStart);
});
