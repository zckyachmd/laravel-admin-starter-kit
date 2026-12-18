import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';

for (const width of [390, 1440]) {
  test('directory holds its viewport while sort, filter and search resolve at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
      meta: { account_preferences: { locale: 'en', theme: 'light' } },
    } }));
    let release: (() => void) | undefined;
    let requested: string | undefined;
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, async (route) => {
      const params = new URL(route.request().url()).searchParams;
      const marker = params.get('q') ?? params.get('status') ?? params.get('sort') ?? '';
      requested = marker;
      await new Promise<void>((resolve) => { release = resolve; });
      if (marker === 'fail') return route.fulfill({ status: 403, json: { message: 'Forbidden' } });
      return route.fulfill({ json: {
        data: [{ id: fixtureId(42), name: marker || 'Initial reviewer', email: 'synthetic@example.test', is_disabled: false, is_admin: false }],
        meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, next_cursor: null, can_export: true },
      } });
    });
    try {
      await page.goto(prefix + '/users?lang=en&columns=status,role,teams,security,last_login_at,created_at');
      const table = page.getByRole('table', { name: 'User Directory' });
      const panel = page.locator('.users-panel');
      const viewport = page.locator('.data-table-viewport');
      const exportButton = page.getByRole('button', { name: 'Export', exact: true });
      const input = page.getByRole('textbox', { name: 'Search by name or email' });
      const status = table.getByRole('columnheader', { name: width === 1440 ? 'Account created' : 'Status', exact: true }).getByRole('button');
      await expect.poll(() => requested).toBe('');
      const cold = panel.locator('.users-table-skeleton');
      await expect(cold).toHaveAttribute('inert', '');
      await expect(cold.locator('thead [data-column="name"]')).toBeVisible();
      await expect(cold.locator('thead [data-column="created_at"]'))[width === 1440 ? 'toBeVisible' : 'toBeHidden']();
      await expect(cold.locator('tbody tr')).toHaveCount(4);
      await expect(table).toHaveCount(0);
      await expect(panel.getByRole('status')).toHaveText('Loading users…');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await panel.screenshot({ path: info.outputPath('table-cold.png'), animations: 'disabled' });
      release?.();
      await expect(table.getByRole('rowheader', { name: /Initial reviewer/ })).toBeVisible();
      await expect(cold).toHaveCount(0);
      await status.scrollIntoViewIfNeeded();
      const scrollLeft = await viewport.evaluate((element) => element.scrollLeft);
      if (width === 1440) expect(scrollLeft).toBeGreaterThan(0);
      const originalHeight = (await panel.boundingBox())?.height;
      async function inspect(marker: string) {
        await expect.poll(() => requested).toBe(marker);
        await expect(panel.getByRole('status').filter({ hasText: 'Updating…' })).toHaveCount(1);
        await expect(table.locator('thead [data-slot=directory-updating]')).toBeVisible();
        await expect(table.locator('tbody')).toHaveAttribute('inert', '');
        await expect(table.getByRole('rowheader')).toHaveCount(0);
        await expect(exportButton).toHaveAttribute('aria-disabled', 'true');
        await expect(page.locator('.users-table-skeleton')).toHaveCount(0);
        await expect(page.locator('.portal-route-progress[data-state="pending"]')).toHaveCount(0);
        expect((await panel.boundingBox())?.height).toBe(originalHeight);
      }
      const sort = width === 1440 ? 'created_at_desc' : 'status_asc';
      await status.press('Enter');
      await inspect(sort);
      await panel.screenshot({ path: info.outputPath('table-updating.png'), animations: 'disabled' });
      await expect(status).toBeFocused();
      await expect.poll(() => viewport.evaluate((element) => element.scrollLeft)).toBe(scrollLeft);
      release?.();
      await expect(table.getByRole('rowheader', { name: new RegExp(sort) })).toBeVisible();
      const filterToggle = page.locator('.users-filter-trigger');
      if (await filterToggle.isVisible()) await filterToggle.click();
      await page.locator('.users-filter-form button[id$="-status"]').click();
      await page.getByRole('menuitemradio', { name: 'Active', exact: true }).click();
      await inspect('active');
      release?.();
      await expect(table.getByRole('rowheader', { name: /active/ })).toBeVisible();
      await input.fill('Synthetic');
      await inspect('Synthetic');
      await expect(input).toBeFocused();
      release?.();
      await expect(table.getByRole('rowheader', { name: /Synthetic/ })).toBeVisible();
      await input.fill('fail');
      await inspect('fail');
      release?.();
      await expect(panel.getByRole('alert')).toBeVisible();
      await expect(table).toHaveCount(0);
    } finally {
      release?.();
    }
  });
}
