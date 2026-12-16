import { expect, test } from '@playwright/test';

for (const width of [320, 1440]) {
  test(`account surfaces stay proportionate on a ${width}px light/dark viewport`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Run with the disposable cross-app fixture.');
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: width < 500 ? 'dark' : 'light' });
    await page.goto('/login?lang=id');
    await page.locator('[name=identifier]').fill('browser-fixture@example.test');
    await page.locator('[name=password]').fill(password);
    await page.locator('button[type=submit]').click();
    await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
    await page.goto('/account?lang=id#account-profile');
    const tabs = page.getByRole('navigation', { name: 'Pengaturan akun' });
    const capture = process.env.ACCOUNT_TOAST_CAPTURE_DIR;
    await expect(page.getByText('browser-fixture@example.test', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(page.getByText(/Pengiriman email tidak tersedia/)).toHaveCount(0);
    if (capture) await page.screenshot({ path: `${capture}/profil-${width}.png`, animations: 'disabled' });
    await tabs.getByRole('link', { name: 'Preferensi' }).click();
    const language = page.getByRole('combobox', { name: 'Bahasa', exact: true });
    await expect(language).toHaveAttribute('data-slot', 'select-trigger');
    await expect(page.getByText(/^Contoh tampilan waktu:/)).toHaveCSS('font-size', '12px');
    if (capture) await page.screenshot({ path: `${capture}/preferensi-${width}.png`, animations: 'disabled' });
    await language.press('Space');
    await expect(page.getByRole('listbox')).toBeVisible();
    if (capture) await page.screenshot({ path: `${capture}/select-${width}.png`, animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(language).toBeFocused();
    await tabs.getByRole('link', { name: 'Sesi', exact: true }).click();
    await expect(page.getByText('Sesi ini', { exact: true })).toBeVisible();
    const refresh = page.getByRole('button', { name: 'Muat ulang sesi' });
    if (width < 500) {
      expect((await refresh.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      expect((await refresh.boundingBox())?.width).toBe(44);
    }
    if (capture) await page.screenshot({ path: `${capture}/sesi-${width}.png`, animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
