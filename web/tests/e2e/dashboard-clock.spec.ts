import { expect, test } from '@playwright/test';

test.use({ locale: 'id-ID', timezoneId: 'Asia/Jakarta' });

test('shows the daily dashboard across local midnight at desktop and mobile widths', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('This test requires the disposable cross-app fixture');
  await page.clock.install({ time: new Date('2026-12-15T16:59:00Z') });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?lang=id');
  await page.getByLabel('Alamat email atau nama pengguna').fill('browser-fixture@example.test');
  await page.getByLabel('Kata sandi', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dasbor' })).toBeVisible();
  const hero = page.locator('.dashboard-hero');
  await expect(hero.getByRole('heading', { name: 'Selamat malam, Browser.' })).toBeVisible();
  await expect(hero.locator('.dashboard-clock-reading time')).toHaveText('23.59');
  await expect(hero.locator('.dashboard-clock-date')).toHaveAttribute('datetime', '2026-12-15');
  await expect(hero.getByText('Ruang untuk berpikir jernih dan bekerja bersama.')).toBeVisible();

  await page.clock.fastForward(60_000);
  await expect(hero.locator('.dashboard-clock-reading time')).toHaveText('00.00');
  await expect(hero.locator('.dashboard-clock-date')).toHaveAttribute('datetime', '2026-12-16');
  await expect(hero.getByText('Pekerjaan yang rapi membantu orang berikutnya.')).toBeVisible();

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(hero.locator('.dashboard-hero-clock')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const profile = page.getByRole('link', { name: 'Profil Informasi pribadi' });
  await expect(profile).toHaveAttribute('href', '/account?lang=id#account-profile');
  await profile.click();
  await expect(page.locator('#account-profile')).toContainText('Akun');
});
