import { expect, test } from '@playwright/test';

test('a failed startup asset offers manual reload and does not loop or replace the selected language', async ({ page }) => {
  let assets = 0;
  await page.route(/\/portal-assets\/assets\/router-[\w-]+\.js$/, async (route) => {
    assets++;
    if (assets === 1) await route.fulfill({ status: 404 });
    else await route.continue();
  });
  await page.goto('/login?lang=id');
  await expect(page.getByRole('heading', { name: 'Halaman belum selesai dimuat' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  expect(assets).toBe(1);
  await page.getByRole('button', { name: 'Muat ulang halaman' }).click();
  await expect(page.getByRole('heading', { name: 'Masuk', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/login\?lang=id$/);
  expect(assets).toBe(2);
});
