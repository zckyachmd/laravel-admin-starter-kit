import { expect, test } from '../cross-app-test';

for (const cooldown of ['none', 'existing', 'first-check'] as const) {
  test(`confirmed logout updates a hidden tab without WebSocket or refresh (${cooldown})`, async ({ context, page }) => {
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

    if (cooldown !== 'none') {
      await sibling.route('**/api/v1/auth/session', (route) => route.fulfill({
        status: 429, headers: { 'Retry-After': '2' },
      }), { times: 1 });
      if (cooldown === 'existing') {
        const limited = sibling.waitForResponse((response) => response.status() === 429
          && new URL(response.url()).pathname === '/api/v1/auth/session');
        await page.evaluate(() => localStorage.setItem('portal.auth.logout', 'rate-limit-hint'));
        await limited;
      }
    }

    const limitedOnLogout = cooldown === 'first-check' ? sibling.waitForResponse((response) => response.status() === 429
      && new URL(response.url()).pathname === '/api/v1/auth/session') : undefined;
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('group', { name: 'Account menu' }).getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/login/);
    await limitedOnLogout;
    await expect(sibling).toHaveURL(/\/login/, { timeout: 10000 });
    expect(await sibling.evaluate(() => performance.timeOrigin)).toBe(navigationStart);
  });
}

test('authenticated account denied workspace access can sign out without workspace details', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-member@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  const denied = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/auth/session'
    && response.status() === 403);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const result = await (await denied).json();
  expect(result).toEqual({ account_id: expect.any(Number) });
  const logout = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/auth/logout');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  const confirmed = await logout;
  expect(confirmed.status()).toBe(204);
  expect(confirmed.request().headers()['x-expected-account']).toBe(String(result.account_id));
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
});
