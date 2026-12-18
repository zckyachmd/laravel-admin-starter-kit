import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const reviewer = { id: fixtureId(7), name: 'Fixture Reviewer', email: 'reviewer@example.test', navigation: { users: true } };
const row = { id: fixtureId(42), name: 'Visible Fixture', email: 'visible@example.test', is_admin: false, is_disabled: false };

for (const sample of [
  { width: 320, locale: 'id', empty: 'Belum ada akun untuk ditampilkan', noMatch: 'Tidak ada pengguna yang ditemukan.', all: 'Tampilkan semua pengguna',
    emptyPage: 'Tidak ada pengguna di halaman ini', firstPage: 'Ke halaman pertama' },
  { width: 1440, locale: 'en', empty: 'No accounts to display', noMatch: 'No users found.', all: 'Show all users',
    emptyPage: 'No users on this page', firstPage: 'Go to first page' },
]) {
  test(`directory distinguishes scoped empty, zero matches and unavailable page at ${sample.width}px`, async ({ page }, info) => {
    const { width, locale, empty, noMatch, all, emptyPage, firstPage } = sample;
    await page.setViewportSize({ width, height: 790 });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: width === 320 ? 'dark' : 'light' });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: reviewer,
      meta: { account_preferences: { locale, theme: 'system' } },
    } }));
    let noData = true;
    const teams = [{ id: fixtureId(3), name: 'Fixture Team' }];
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
      const params = new URL(route.request().url()).searchParams;
      const filtered = params.has('q');
      const current = Number(params.get('page') ?? 1);
      const populated = !noData && !filtered;
      return route.fulfill({ json: {
        data: populated && current === 1 ? [row] : [],
        meta: { current_page: current, last_page: 1, per_page: 25, total: populated ? 1 : 0, teams,
          stats: { total: Number(!noData), active: Number(!noData), disabled: 0 } },
      } });
    });

    const search = page.getByRole('search').getByRole('textbox');
    const state = page.locator('.users-table-empty');
    await page.goto('/users?lang=' + locale);
    await expect(state.getByRole('heading', { name: empty })).toBeVisible();
    await expect(state.getByRole('button')).toHaveCount(0);
    await expect(search).toBeVisible();
    await page.screenshot({ path: info.outputPath('empty-directory.png'), animations: 'disabled' });

    noData = false;
    await page.goto('/users?lang=' + locale + `&q=missing&status=disabled&team_id=${fixtureId(3)}`);
    await expect(state.getByRole('heading', { name: noMatch })).toBeVisible();
    await expect(search).toHaveValue('missing');
    const reset = state.getByRole('button', { name: all });
    await expect(reset).toBeVisible();
    await expect(state.getByRole('button')).toHaveCount(1);
    expect((await reset.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath('empty-filtered.png'), animations: 'disabled' });
    await page.clock.install();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1_000)));
    await search.fill('uncommitted draft');
    await reset.press('Enter');
    await page.clock.runFor(300);
    await page.clock.resume();
    await expect(page).toHaveURL(new RegExp('/users\\?lang=' + locale + '$'));
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(page.getByRole('rowheader', { name: /Visible Fixture/ })).toBeVisible();

    await page.goto('/users?lang=' + locale + '&view=page&page=3&status=active');
    await expect(state.getByRole('heading', { name: emptyPage })).toBeVisible();
    await expect(state.getByRole('heading', { name: empty })).toHaveCount(0);
    await state.getByRole('button', { name: firstPage }).press('Enter');
    await expect(page).toHaveURL(/view=page&status=active$/);
    await expect(page.getByRole('rowheader', { name: /Visible Fixture/ })).toBeVisible();
    await expect(page.locator('.users-panel')).toBeFocused();
  });
}
