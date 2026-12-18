import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const mode of ['light', 'dark', 'touch'] as const) {
  test.describe(mode, () => {
    const touch = mode === 'touch';
    test.use({ viewport: { width: touch ? 390 : 1440, height: 620 }, hasTouch: touch });

    test('keeps native scrolling with the workspace scrollbar theme', async ({ page }, info) => {
      const members = Array.from({ length: 25 }, (_, index) => ({
        id: fixtureId(index + 1), name: 'QA user ' + (index + 1), email: 'fixture@example.test', is_disabled: false,
        teams: [],
      }));
      await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
        data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
        meta: { account_preferences: { locale: 'en', theme: mode === 'dark' ? 'dark' : 'light' } },
      } }));
      await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
        data: members, meta: { current_page: 1, last_page: 1, per_page: 25, total: 25, next_cursor: null,
          stats: { total: 25, active: 25, disabled: 0 }, teams: [] },
      } }));
      await page.route(`**/api/v1/users/${fixtureId(1)}`, (route) => route.fulfill({ json: { data: members[0] } }));
      await page.goto('/users?lang=en');
      const table = page.locator('.data-table-viewport');
      const root = page.locator('html');
      await expect(table.getByRole('rowheader')).toHaveCount(25);
      const color = touch ? 'auto' : mode === 'dark'
        ? 'rgb(134, 132, 138) rgba(0, 0, 0, 0)'
        : 'rgb(130, 123, 114) rgba(0, 0, 0, 0)';
      for (const surface of [root, page.locator('.portal-content'), table]) {
        await expect(surface).toHaveCSS('scrollbar-color', color);
      }
      await expect(table).toHaveCSS('scrollbar-gutter', 'stable');
      await expect(table).toHaveCSS('scrollbar-width', 'auto');
      await table.hover();
      await page.mouse.wheel(0, 155);
      await expect.poll(() => table.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      await page.screenshot({ path: info.outputPath('table-scrolling.png') });
      await table.evaluate((element) => { element.scrollTop = 0; });
      await page.getByRole('button', { name: 'Actions for QA user 1', exact: true }).click();
      await page.getByRole('menuitem', { name: 'View details' }).click();
      const drawer = page.getByRole('dialog', { name: 'User details' });
      await expect(drawer).toBeVisible();
      await expect(drawer.locator('.ui-drawer-body')).toHaveCSS('scrollbar-color', color);
      await page.screenshot({ path: info.outputPath('details-drawer.png') });
      if (!touch) {
        await page.emulateMedia({ contrast: 'more' });
        await expect(table).toHaveCSS('scrollbar-color', mode === 'dark'
          ? 'rgb(244, 244, 245) rgba(0, 0, 0, 0)'
          : 'rgb(24, 24, 27) rgba(0, 0, 0, 0)');
        await page.emulateMedia({ forcedColors: 'active' });
        await expect(table).toHaveCSS('scrollbar-color', 'auto');
      }
    });
  });
}
