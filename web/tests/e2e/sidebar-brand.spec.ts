import { fixtureId } from '../support/fixture-id';
import { existsSync } from 'node:fs';
import { expect, test } from '../cross-app-test';

const hasLogo = existsSync(new URL('../../branding/logo.png', import.meta.url));
const name = process.env.APP_NAME || 'Laravel Portal Starter Kit';
const suppliedTagline = process.env.VITE_BRAND_TAGLINE?.trim() || '';
const tagline = suppliedTagline.length <= 120 && !/[\p{Cc}\p{Cf}]/u.test(suppliedTagline) ? suppliedTagline : '';
const initial = (name.match(/\p{L}|\p{N}/u)?.[0] ?? Array.from(name.trim())[0] ?? 'P').toUpperCase();

for (const { width, locale } of [{ width: 1440, locale: 'en' }, { width: 390, locale: 'id' }]) {
  test(`uses packaged sidebar branding at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(7), name: 'Fixture Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
      meta: { account_preferences: { locale, theme: 'light' } },
    } }));
    await page.goto('/dashboard?lang=' + locale);
    await expect(page.getByRole('heading', { name: locale === 'id' ? 'Dasbor' : 'Dashboard', exact: true })).toBeVisible();
    const mobile = width < 640;
    if (mobile) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    const brand = page.locator(mobile ? '.portal-drawer-header .portal-shell-brand' : '.portal-sidebar .portal-shell-brand');
    const mark = brand.locator('.portal-mark');
    const logo = mark.locator('img');

    await expect(brand.locator('strong')).toHaveText(name);
    await expect(brand.locator('small')).toHaveText(tagline || (locale === 'id' ? 'Ruang kerja internal' : 'Internal workspace'));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (hasLogo) {
      await expect(logo).toHaveAttribute('src', /^data:image\/png;base64,/);
      await expect(logo).toHaveAttribute('alt', '');
      await expect.poll(() => logo.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
      await page.screenshot({ path: info.outputPath('sidebar-brand.png'), animations: 'disabled' });
      await logo.dispatchEvent('error');
    }
    await expect(logo).toHaveCount(0);
    await expect(mark).toHaveText(initial);
    await expect(brand.locator('strong')).toHaveText(name);
    await page.screenshot({ path: info.outputPath('sidebar-brand-fallback.png'), animations: 'disabled' });
  });
}
