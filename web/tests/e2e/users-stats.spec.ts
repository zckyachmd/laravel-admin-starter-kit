import { expect, test } from '../cross-app-test';

for (const { width, locale } of [{ width: 1440, locale: 'en' }, { width: 390, locale: 'id' }, { width: 320, locale: 'id' }]) {
  test(`user metrics and page description at ${width}px (${locale})`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: 7, name: 'Fixture Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale, theme: 'light' } },
    } }));
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [{ id: 42, name: 'Synthetic User', email: 'row@example.test', is_admin: false, is_disabled: false, teams: [] }],
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, next_cursor: null, prev_cursor: null,
        stats: { total: 12_843, active: 12_801, disabled: 42, requires_setup: 0 } },
    } }));
    await page.goto('/users?lang=' + locale);
    const header = page.locator('.users-directory-heading');
    await expect(header.getByRole('heading', { level: 1 })).toHaveText(locale === 'id' ? 'Pengguna' : 'User Directory');
    await expect(header.locator('p')).toHaveText(locale === 'id'
      ? 'Kelola akun pengguna, tinjau akses, dan cek status keamanan.'
      : 'Manage user accounts, review access, and check security status.');
    const metrics = page.locator('dl.users-metrics');
    await expect(metrics.locator('dt')).toHaveText(locale === 'id' ? ['Total akun', 'Aktif', 'Nonaktif'] : ['Total accounts', 'Active', 'Disabled']);
    await expect(metrics.locator('dd')).toHaveText(['12,843', '12,801', '42'].map((value) => locale === 'id' ? value.replace(',', '.') : value));
    await expect(page.getByText(locale === 'id' ? 'Semua akun' : 'All accounts', { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(await metrics.locator('.users-metric').evaluateAll((cards) => cards.every((card) => card.scrollWidth <= card.clientWidth))).toBe(true);
    await page.screenshot({ path: info.outputPath('users-stats.png'), animations: 'disabled' });
  });
}
