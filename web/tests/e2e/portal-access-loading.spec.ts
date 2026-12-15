import { expect, test } from '@playwright/test';

for (const width of [1440, 390]) {
  test(`initial access check uses a dedicated loading screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let release: () => void = () => {};
    const waitForRelease = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/v1/auth/session', async (route) => {
      await waitForRelease;
      await route.continue();
    });

    try {
      await page.goto('/dashboard?lang=id');
      const loading = page.getByRole('main', { name: 'Memeriksa akses' });
      await expect(loading).toBeVisible();
      await expect(loading.getByRole('status')).toHaveText('Memastikan sesi Anda masih aktif.');
      await expect(loading.locator('.portal-access-loading-track > span')).toHaveCSS('animation-name', 'none');
      await expect(page.getByRole('navigation')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

      release();
      await expect(page).toHaveURL(/\/login\?lang=id$/);
      await expect(page.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();
      await expect(loading).toHaveCount(0);
    } finally {
      release();
    }
  });
}
