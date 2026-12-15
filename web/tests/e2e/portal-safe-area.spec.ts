import { expect, test } from '@playwright/test';

test('Portal keeps header controls, drawer and command above the iPhone display insets', async ({ browser, baseURL }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password || !baseURL) throw new Error('Use the disposable cross-app fixture.');
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await page.goto('/login?lang=en');
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/);
    await page.addStyleTag({ content: ':root { --portal-safe-top: 47px; --portal-safe-bottom: 34px; }' });
    await expect(page.locator('.portal-auth-header')).toBeVisible();
    expect((await page.locator('.portal-auth-header').boundingBox())!.y).toBe(47);
    await page.getByLabel('Email address or username', { exact: true }).fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const menu = page.getByRole('button', { name: 'Menu', exact: true });
    await expect(menu).toBeVisible();
    expect((await page.locator('.portal-topbar').boundingBox())!.y).toBe(47);
    expect((await menu.boundingBox())!.y).toBeGreaterThan(47);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await menu.click();
    const drawer = page.getByRole('dialog', { name: 'Menu', exact: true });
    await expect(drawer).toBeVisible();
    expect((await drawer.getByRole('button', { name: 'Close menu' }).boundingBox())!.y).toBeGreaterThanOrEqual(59);
    await drawer.getByRole('button', { name: 'Search commands' }).click();
    const search = page.getByRole('dialog', { name: 'Search commands' });
    await expect(search).toBeVisible();
    const rect = (await search.boundingBox())!;
    expect(rect.y).toBeGreaterThanOrEqual(47);
    expect(rect.y + rect.height).toBeLessThanOrEqual(811);
  } finally {
    await context.close();
  }
});
