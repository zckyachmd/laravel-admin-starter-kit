import { existsSync } from 'node:fs';
import { expect, test } from '../cross-app-test';

const segment = process.env.CROSS_APP_PORTAL_PREFIX ?? '';
const scope = segment ? `/${segment}/` : '/';
const appName = process.env.APP_NAME || 'Laravel Portal Starter Kit';
const logoConfigured = existsSync(new URL('../../branding/logo.png', import.meta.url));

test('error pages show real public identity, then the one public offline document uses it', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const logo = (selector: string) => page.locator(selector + ' img');
  async function checkLogo(selector: string) {
    if (logoConfigured) {
      await expect(logo(selector)).toHaveAttribute('src', /^data:image\/png;base64,/);
      expect(await logo(selector).evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    } else {
      await expect(logo(selector)).toHaveCount(0);
      await expect(page.locator(selector + ' :is(.portal-mark,.brand)')).toHaveText(appName.match(/\p{L}|\p{N}/u)?.[0].toUpperCase() ?? 'A');
    }
  }

  await page.goto(scope + 'login?lang=id');
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL), { timeout: 15_000 })
    .toBe(baseURL + scope + 'sw.js');
  await expect(page.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();

  expect((await page.goto(scope + 'unknown-branding-test?lang=id'))?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Halaman tidak ditemukan' })).toBeVisible();
  await expect(page.getByRole('banner').getByText(appName, { exact: true })).toBeVisible();
  await expect(page.getByRole('contentinfo').getByText(new RegExp('^©'))).toContainText(appName);
  await expect(page).toHaveTitle('Halaman tidak ditemukan - ' + appName);
  await checkLogo('.auth-header .portal-brand');

  await page.goto(scope + 'login?lang=id');
  await expect(page.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();
  const traffic: string[] = [];
  page.on('request', (request) => traffic.push(request.url()));
  await context.setOffline(true);
  try {
    const response = await page.reload();
    expect(response?.status()).toBe(503);
    await expect(page.getByRole('heading', { name: 'Koneksi internet terputus' })).toBeVisible();
    await expect(page.getByRole('banner').locator('[data-brand-name][lang=id]')).toHaveText(appName);
    await expect(page.getByText(appName + ' · Status koneksi', { exact: true })).toBeVisible();
    await expect(page).toHaveTitle('Koneksi terputus · ' + appName);
    await checkLogo('.offline-identity');
    expect(traffic).toEqual([baseURL + scope + 'login?lang=id']);
    const captures = process.env.PORTAL_CONNECTION_CAPTURE_DIR;
    if (captures) await page.screenshot({ path: `${captures}/offline-brand-${segment || 'root'}-${logoConfigured ? 'logo' : 'initials'}.png` });
  } finally {
    await context.setOffline(false);
  }
});

test('initial API failure uses real packaged artwork if present but never invents a name', async ({ page }) => {
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({ status: 503, body: '' }));
  await page.goto(scope + 'login?lang=id');
  await expect(page.getByRole('heading', { name: 'Akses belum bisa diperiksa' })).toBeVisible();
  await expect(page.getByRole('banner').getByText('Aplikasi', { exact: true })).toBeVisible();
  await expect(page).toHaveTitle('Akses belum bisa diperiksa - Aplikasi');
  await expect(page.getByRole('contentinfo')).not.toContainText('©');
  await expect(page.locator('.auth-header .portal-brand img')).toHaveCount(logoConfigured ? 1 : 0);
  expect(await page.evaluate(() => localStorage.getItem('starter:public-app-name'))).toBeNull();
});
