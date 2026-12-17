import { expect, test } from '../cross-app-test';

test('Account route keeps the bar pending until its lazy view is ready without visible loading text', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Run with the disposable cross-app fixture.');
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/portal-assets\/assets\/account-page-[^/]+\.js$/, async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto('/login?lang=id');
    await page.locator('[name=identifier]').fill('browser-fixture@example.test');
    await page.locator('[name=password]').fill(password);
    await page.locator('button[type=submit]').click();
    await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
    await page.getByRole('main').locator('a[href*="account-profile"]').click();
    const bar = page.locator('.portal-route-progress');
    const pending = page.locator('[data-workspace-route-pending]');
    await expect(bar).toHaveAttribute('data-state', 'pending');
    await expect(pending).toHaveClass('sr-only');
    await expect(page.locator('.account-page-skeleton')).toBeVisible();
    await expect(page.locator('.account-page-skeleton [data-slot="skeleton"]').first()).toBeVisible();
    expect((await pending.boundingBox())?.height).toBe(1);
    await expect(page.getByRole('heading', { name: 'Akun', exact: true })).toHaveCount(0);
    release();
    await expect(page.getByRole('heading', { name: 'Akun', exact: true })).toBeVisible();
    await expect(bar).toHaveAttribute('data-state', 'settled');
    await expect(pending).toHaveCount(0);
    await expect(page.locator('.account-page-skeleton')).toHaveCount(0);
  } finally {
    release();
  }
});
