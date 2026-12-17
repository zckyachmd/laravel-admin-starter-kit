import { expect, test } from '../cross-app-test';

test('a failed startup asset offers manual reload and does not loop or replace the selected language', async ({ page }) => {
  let assets = 0;
  let documentLoads = 0;
  let restoreAsset = false;
  await page.route('**/login?lang=id', async (route) => {
    if (route.request().isNavigationRequest()) documentLoads++;
    await route.continue();
  });
  await page.route(/\/portal-assets\/assets\/router-[\w-]+\.js$/, async (route) => {
    assets++;
    if (!restoreAsset) await route.fulfill({ status: 404, headers: { 'Cache-Control': 'no-store' } });
    else await route.continue();
  });
  await page.goto('/login?lang=id');
  await expect(page.getByRole('heading', { name: 'Muat ulang halaman ini' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  const capture = process.env.PORTAL_CONNECTION_CAPTURE_DIR;
  if (capture) await page.screenshot({ path: `${capture}/error-reload-id.png`, animations: 'disabled' });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  const failedAssets = assets;
  expect(failedAssets).toBeGreaterThan(0);
  expect(documentLoads).toBe(1);
  restoreAsset = true;
  await page.getByRole('button', { name: 'Muat ulang halaman' }).click();
  await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/login\?lang=id$/);
  expect(assets).toBeGreaterThan(failedAssets);
  expect(documentLoads).toBe(2);
});
