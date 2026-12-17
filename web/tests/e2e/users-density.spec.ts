import { expect, test } from '../cross-app-test';

const metrics = { total: 1284, active: 1195, disabled: 89, requires_setup: 0 };
const longName = 'Nara Lestari Prameswari Adiningrum Kusumawardhani Wijayakusuma Suryaningrat';
const longEmail = 'nara.lestari.prameswari.adiningrum.kusumawardhani@example.test';
const longTeam = 'Pengembangan Produk dan Layanan Regional Operasional Indonesia Timur';
const shortName = 'Nara Lestari';
const buildUser = (id: number) => ({
  id,
  name: id === 1 ? longName : 'Pengguna Demo ' + id,
  email: id === 1 ? longEmail : 'user' + id + '@example.test',
  is_admin: false,
  is_disabled: id % 7 === 0,
  platform_role: id === 1 ? 'app-admin' : null,
  teams: [{ id: 3, name: id === 1 ? longTeam : 'Operasional' }, { id: 4, name: 'Pengembangan Produk dan Layanan' }],
  security: { email_verified: id % 3 !== 0, passkey_configured: true, totp_configured: id % 2 === 0 },
});

for (const width of [1440, 768, 390, 320]) {
  test('directory proportions across data states at ' + width, async ({ page }, info) => {
    const locale = width === 768 ? 'en' : 'id';
    await page.setViewportSize({ width, height: 840 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: 200, name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale, theme: 'light' } },
    } }));
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
      const q = new URL(route.request().url()).searchParams.get('q');
      const data = Array.from({ length: q === 'kosong' ? 0 : q === shortName ? 1 : 22 }, (_, i) => buildUser(i + 1));
      return route.fulfill({ json: { data, meta: { current_page: 1, last_page: 1, per_page: 25, total: data.length, can_export: true, stats: metrics,
        next_cursor: null, prev_cursor: null, teams: [{ id: 3, name: 'Operasional' }, { id: 4, name: 'Pengembangan Produk dan Layanan' }] } } });
    });
    await page.route('**/api/v1/users/1', (route) => route.fulfill({ json: { data: buildUser(1) } }));
    await page.route('**/api/v1/users/1/security-recovery', (route) => route.fulfill({ json: { data: { can_resend_verification: false } } }));

    async function capture(state: string) {
      await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' });
      expect(await page.locator('html').evaluate((doc) => doc.scrollWidth)).toBeLessThanOrEqual(width);
    }

    await page.goto('/users?lang=' + locale);
    const region = page.getByRole('region', { name: locale === 'id' ? 'Pengguna' : 'User Directory', exact: true });
    await expect(region.getByRole('rowheader')).toHaveCount(22);
    const rowHeights = await region.locator('tbody tr').evaluateAll((rows) =>
      rows.slice(0, 7).map((row) => row.getBoundingClientRect().height));
    expect(Math.max(...rowHeights) - Math.min(...rowHeights)).toBeLessThanOrEqual(1);
    const first = region.getByRole('row').nth(1);
    const indicator = first.getByText(longName, { exact: true });
    await expect(indicator).toHaveCSS('text-overflow', 'ellipsis');
    await expect(indicator).toHaveCSS('white-space', 'nowrap');
    expect(await indicator.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
    await expect(first.getByText(longEmail, { exact: true })).toHaveCSS('text-overflow', 'ellipsis');
    if (width === 1440) {
      await expect(first.getByText(longTeam, { exact: true })).toHaveCSS('text-overflow', 'ellipsis');
      await expect(first.getByText('+1', { exact: true })).toBeVisible();
    }
    const action = await first.locator('.users-row-menu').boundingBox();
    expect(action?.height).toBeGreaterThanOrEqual(44);
    if (width < 620) expect((await first.locator('.users-row-expand').boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await capture('directory-dense');

    const filter = page.getByRole('button', { name: 'Filter', exact: true });
    await filter.click();
    await expect(filter).toHaveAttribute('aria-expanded', 'true');
    if (width >= 768) {
      const search = await page.locator('input[name=q]').boundingBox();
      const control = await filter.boundingBox();
      expect(search?.y).toBe(control?.y);
    }
    await capture('directory-filters');

    await page.goto('/users?lang=' + locale + '&q=' + encodeURIComponent(shortName));
    await expect(region.getByRole('rowheader')).toHaveCount(1);
    const singleHeight = (await region.boundingBox())!.height;
    expect(singleHeight).toBeGreaterThanOrEqual(105);
    expect(singleHeight).toBeLessThanOrEqual(120);
    await capture('directory-single');
    await page.goto('/users?lang=' + locale + '&q=kosong');
    await expect(page.getByText(locale === 'id' ? 'Tidak ada pengguna yang ditemukan.' : 'No users found.', { exact: true })).toBeVisible();
    const reset = await page.locator('.users-table-empty').getByRole('button').boundingBox();
    expect(reset?.height).toBe(44);
    await capture('directory-empty');

    await page.goto('/users/1?lang=' + locale + '&tab=security');
    const detail = page.getByRole('dialog', { name: locale === 'id' ? 'Detail pengguna' : 'User details' });
    await expect(detail.getByRole('heading', { name: longName })).toBeVisible();
    const tabs = detail.locator('.user-detail-tabs');
    expect(await tabs.evaluate((element) => element.scrollWidth)).toBe(await tabs.evaluate((element) => element.clientWidth));
    const heading = detail.getByRole('heading', { name: longName });
    await expect(heading).toHaveCSS('white-space', 'nowrap');
    await expect(heading).toHaveCSS('text-overflow', 'ellipsis');
    const identity = detail.locator('.user-detail-identity');
    await expect(identity.getByText(longEmail, { exact: true })).toHaveCSS('text-overflow', 'ellipsis');
    await expect(identity.locator('[data-status="active"]')).toBeVisible();
    await capture('drawer-security');
    await detail.getByRole('link', { name: locale === 'id' ? 'Ringkasan' : 'Overview' }).click();
    const overview = detail.locator('.users-details');
    await expect(overview.getByText(longName, { exact: true })).toHaveCSS('white-space', 'normal');
    await expect(overview.getByText(longEmail, { exact: true })).toHaveCSS('white-space', 'normal');
    await capture('drawer-full-identity');
  });
}
