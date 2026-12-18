import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const states = [
  { id: fixtureId(1), name: 'Ari Wijaya', status: 'active', variant: 'outline', en: 'Active', idLabel: 'Aktif' },
  { id: fixtureId(2), name: 'Dea Prameswari', status: 'disabled', variant: 'destructive', en: 'Disabled', idLabel: 'Nonaktif' },
  { id: fixtureId(3), name: 'Nara Lestari', status: 'setup', variant: 'secondary', en: 'Setup required', idLabel: 'Perlu penyiapan akun' },
] as const;

for (const [width, locale, theme] of [[320, 'en', 'light'], [320, 'id', 'dark'], [1440, 'id', 'light'], [1440, 'en', 'dark']] as const) {
  test(`${width}px ${locale} ${theme}: account status stays readable and compact`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
      meta: { account_preferences: { locale, theme } },
    } }));
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: states.map(({ id, name, status }) => ({ id, name, email: `demo-${id}@example.test`, teams: [],
        is_admin: false, is_disabled: status === 'disabled', requires_setup: status === 'setup' })),
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 3, next_cursor: null,
        stats: { total: 3, active: 1, disabled: 1, requires_setup: 1 }, teams: [] },
    } }));
    await page.goto(`/users?lang=${locale}`);
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
    const table = page.getByRole('table', { name: locale === 'en' ? 'User Directory' : 'Pengguna' });
    await expect(table.getByRole('columnheader', { name: 'Status', exact: true })).toBeVisible();
    for (const state of states) {
      const row = table.getByRole('row', { name: new RegExp(state.name) });
      const status = row.getByRole('cell', { name: locale === 'en' ? state.en : state.idLabel, exact: true });
      const badge = status.locator('[data-slot=badge]');
      await expect(badge).toHaveAttribute('data-status', state.status);
      await expect(badge).toHaveAttribute('data-variant', state.variant);
      await expect(badge).toHaveCSS('font-weight', '450');
      await expect(badge).toHaveCSS('padding', '1px 6px');
      const wordRects = await badge.evaluate((element) => {
        const node = element.firstChild!;
        const content = node.textContent!;
        return [...content.matchAll(/\S+/g)].map(({ 0: word, index }) => {
          const range = document.createRange();
          range.setStart(node, index);
          range.setEnd(node, index + word.length);
          const bounds = element.getBoundingClientRect();
          const rects = [...range.getClientRects()];
          return { lines: rects.length, fits: rects.every(({ left, right }) => left >= bounds.left && right <= bounds.right) };
        });
      });
      expect(wordRects).toEqual(Array.from({ length: wordRects.length }, () => ({ lines: 1, fits: true })));
      if (width === 320) {
        const name = (await row.getByText(state.name, { exact: true }).boundingBox())!;
        const expand = (await row.getByRole('button', { name: /detail/i }).boundingBox())!;
        const action = (await row.locator('[data-row-actions]').boundingBox())!;
        const statusCell = (await status.boundingBox())!;
        const statusBadge = (await badge.boundingBox())!;
        expect(name.width).toBeGreaterThan(90);
        expect(expand.width).toBe(44);
        expect(expand.height).toBe(44);
        expect(action.width).toBe(44);
        expect(action.height).toBe(44);
        expect(expand.x + expand.width).toBeLessThan(name.x);
        expect(name.x + name.width).toBeLessThanOrEqual(statusCell.x);
        expect(statusBadge.x).toBeGreaterThanOrEqual(statusCell.x);
        expect(statusBadge.x + statusBadge.width).toBeLessThanOrEqual(statusCell.x + statusCell.width);
        expect(statusCell.x + statusCell.width).toBeLessThanOrEqual(action.x + 1);
      }
    }
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath('users-status.png'), animations: 'disabled' });
    if (width === 320) {
      const row = table.getByRole('row', { name: /Ari Wijaya/ });
      const action = row.locator('[data-row-actions]');
      expect((await action.boundingBox())?.width).toBe(44);
      expect((await row.locator('[data-column=name]').boundingBox())!.width).toBeGreaterThanOrEqual(160);
      await row.getByRole('button', { name: /detail/i }).click();
      await expect(table.locator('.data-table-expanded')).toBeVisible();
      await expect(table.locator('[data-status=active]')).toHaveCount(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
