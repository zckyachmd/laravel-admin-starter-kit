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
      const loading = page.getByRole('main', { name: 'Memuat Portal…' });
      await expect(loading).toBeVisible();
      await expect(loading.getByRole('status')).toHaveText('Menyiapkan ruang kerja Anda.');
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

test('one visible loading state spans both authenticated boot checks without duplicate requests', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.goto('/login?lang=id');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();

  let releaseSession: () => void = () => {};
  let releasePreferences: () => void = () => {};
  const sessionHeld = new Promise<void>((resolve) => { releaseSession = resolve; });
  const preferencesHeld = new Promise<void>((resolve) => { releasePreferences = resolve; });
  let sessionReads = 0;
  let preferenceReads = 0;
  await page.route('**/api/v1/auth/session', async (route) => {
    sessionReads++;
    await sessionHeld;
    await route.continue();
  });
  await page.route('**/api/v1/account/preferences', async (route) => {
    preferenceReads++;
    await preferencesHeld;
    await route.continue();
  });

  try {
    await page.reload();
    const loading = page.getByRole('main', { name: 'Memuat Portal…' });
    await expect(loading).toBeVisible();
    await expect.poll(() => sessionReads).toBe(1);
    expect(preferenceReads).toBe(0);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    releaseSession();
    await expect.poll(() => preferenceReads).toBe(1);
    await expect(loading).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Navigasi utama' })).toHaveCount(0);
    releasePreferences();
    await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
    await expect(loading).toHaveCount(0);
    await page.getByRole('contentinfo').getByRole('link', { name: 'Bantuan' }).click();
    await expect(page.getByRole('heading', { name: 'Bantuan', exact: true })).toBeVisible();
    expect(sessionReads).toBe(1);
    expect(preferenceReads).toBe(1);
  } finally {
    releaseSession();
    releasePreferences();
  }
});
