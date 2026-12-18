import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const team = { id: fixtureId(3), name: 'Operations and Eastern Regional Editorial' };
const member = { id: fixtureId(42), name: 'Nara Lestari', email: 'nara.koordinasioperasional@example.test', teams: [team],
  is_admin: false, is_disabled: false, requires_setup: false, status_revision: 0, last_login_at: '2026-08-15T13:00:00Z', created_at: null,
  security: { email_verified: true, passkey_configured: false, totp_configured: true } };

for (const width of [320, 390, 768, 1440]) {
  test('v4 directory columns, filters and export stay consistent at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
      meta: { account_preferences: { locale: 'en', theme: width === 390 ? 'dark' : 'light' } },
    } }));
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [member], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, next_cursor: null, can_export: true,
        stats: { total: 24, active: 19, disabled: 3, requires_setup: 2 }, teams: [team] },
    } }));
    const requests: unknown[] = [];
    await page.route('**/api/v1/users/exports', (route) => {
      requests.push(route.request().postDataJSON());
      return route.fulfill({ status: 202, json: { data: { id: 'fixture-export-' + requests.length, status: 'queued' } } });
    });
    await page.goto(`/users?lang=en&team_id=${fixtureId(3)}`);
    const toolbar = page.locator('.users-toolbar');
    const panel = page.locator('.users-panel');
    const columnButton = toolbar.getByRole('button', { name: 'Table columns' });
    const columns = page.getByRole('menu', { name: 'Table columns' });
    const filter = toolbar.getByRole('button', { name: /^Filter/ });
    const exportButton = toolbar.getByRole('button', { name: 'Export', exact: true });
    const temperature = width < 720;
    await expect(panel.locator('.users-toolbar')).toHaveCount(0);
    await expect(toolbar.getByRole('button').last()).toHaveAccessibleName('Table columns');
    const [columnsBox, exportBox] = await Promise.all([columnButton.boundingBox(), exportButton.boundingBox()]);
    expect(columnsBox!.x).toBeGreaterThan(exportBox!.x);
    expect(columnsBox!.y).toBeCloseTo(exportBox!.y, 0);
    expect(columnsBox!.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole('button', { name: /Show more filters|Hide more filters/ })).toHaveCount(0);
    const filters = page.getByRole('region', { name: 'Directory filters' });
    if (await filter.isVisible()) {
      expect(temperature || width === 768).toBe(true);
      await expect(filters).toBeHidden();
      await filter.click();
    }
    await expect(filters.getByRole('button', { name: 'Teams', exact: true })).toBeVisible();
    await expect(filters.getByRole('button', { name: 'Status', exact: true })).toBeVisible();
    if (await filter.isVisible()) await filter.click();
    if (width === 320) await expect(columnButton.getByText('Columns')).toBeHidden();

    const table = panel.getByRole('table');
    await expect(table.getByRole('columnheader', { name: 'Status' })).toBeVisible();
    if (temperature) {
      await table.getByRole('button', { name: /Show details/ }).click();
      await expect(panel.locator('.data-table-expanded')).toContainText(member.email);
      await expect(panel.locator('.data-table-expanded')).toContainText(team.name);
      await expect(panel.locator('.data-table-expanded')).toContainText('No passkey set up');
    }
    await columnButton.click();
    await expect(columns.getByRole('menuitemcheckbox')).toHaveText(['Status', 'Application role', 'Teams', 'Security', 'Last login', 'Account created']);
    await columns.getByRole('menuitemcheckbox', { name: 'Status' }).click();
    await columns.getByRole('menuitemcheckbox', { name: 'Security' }).click();
    await expect(columns.getByRole('menuitemcheckbox', { name: 'Status' })).toHaveAttribute('aria-checked', 'false');
    await expect(columns.getByRole('menuitemcheckbox', { name: 'Security' })).toHaveAttribute('aria-checked', 'false');
    await page.screenshot({ path: info.outputPath('users-columns.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(columnButton).toBeFocused();
    await expect(table.getByRole('columnheader', { name: 'Status' })).toHaveCount(0);
    await expect(table.getByRole('columnheader', { name: 'Security' })).toHaveCount(0);
    if (temperature) {
      await expect(panel.locator('.data-table-expanded')).not.toContainText('No passkey set up');
      await expect(panel.locator('.data-table-expanded')).toContainText(team.name);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

    await exportButton.click();
    const exportMenu = page.getByRole('menu', { name: 'Export' });
    await expect(exportMenu.locator('.users-export-summary')).toHaveText('1 matching account');
    await expect(exportMenu).not.toContainText('Not included in export:');
    await page.screenshot({ path: info.outputPath('users-export.png'), animations: 'disabled' });
    await exportMenu.getByRole('menuitem', { name: 'Export CSV' }).click();
    await expect.poll(() => requests.length).toBe(1);
    await expect(exportButton).not.toHaveAttribute('aria-busy', 'true');
    await exportButton.click();
    await exportMenu.getByRole('menuitem', { name: 'Export XLSX' }).click();
    await expect.poll(() => requests.length).toBe(2);
    expect(requests).toEqual([
      { team_id: fixtureId(3), format: 'csv', locale: 'en', columns: ['name', 'application_role'] },
      { team_id: fixtureId(3), format: 'xlsx', locale: 'en', columns: ['name', 'application_role'] },
    ]);

    const name = table.getByRole('button', { name: 'Name', exact: true });
    await name.click();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page).toHaveURL(/sort=name_desc/);
    await expect(table.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'descending');
    await expect(table.locator('th[aria-sort]')).toHaveCount(1);
    await name.press('Enter');
    await expect(table.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'ascending');
    await expect(name).toBeFocused();
    await expect(table.getByRole('columnheader', { name: 'Status' })).toHaveCount(0);
    await columnButton.click();
    await columns.getByRole('menuitemcheckbox', { name: 'Status' }).click();
    await page.keyboard.press('Escape');
    await expect(table.getByRole('columnheader', { name: 'Status' })).toBeVisible();
    await expect(panel.locator('.data-table-pager')).toHaveCount(0);
  });
}

for (const width of [390, 1440]) {
  test('application role and optional dates are retained for export at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
      meta: { account_preferences: { locale: 'en', timezone: 'UTC' } },
    } }));
    const seen: string[] = [];
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
      const role = new URL(route.request().url()).searchParams.get('role');
      seen.push(role ?? 'all');
      return route.fulfill({ json: { data: [member], meta: {
        current_page: 1, last_page: 1, per_page: 25, total: 1, next_cursor: null, can_export: true,
        stats: { total: 24, active: 19, disabled: 3, requires_setup: 2 },
      } } });
    });
    const exported: unknown[] = [];
    await page.route('**/api/v1/users/exports', (route) => {
      exported.push(route.request().postDataJSON());
      return route.fulfill({ status: 202, json: { data: { id: 'fixture-export', status: 'queued' } } });
    });
    await page.goto('/users?lang=en');
    await expect(page.getByRole('heading', { name: 'User Directory' })).toBeVisible();
    const toolbar = page.locator('.users-toolbar');
    const filter = toolbar.getByRole('button', { name: /^Filter/ });
    if (await filter.isVisible()) await filter.click();
    const filters = page.getByRole('region', { name: 'Directory filters' });
    await expect(filters.getByRole('button', { name: 'Teams', exact: true })).toHaveCount(0);
    await filters.getByRole('button', { name: 'Roles', exact: true }).click();
    await page.getByRole('menuitemradio', { name: 'User', exact: true }).click();
    await expect(page).toHaveURL(/role=user/);
    await expect.poll(() => seen.at(-1)).toBe('user');
    if (await filter.isVisible()) await filter.click();

    const table = page.getByRole('table', { name: 'User Directory' });
    await expect(table.getByRole('columnheader', { name: 'Last login' })).toHaveCount(0);
    const columnsButton = toolbar.getByRole('button', { name: 'Table columns' });
    await columnsButton.click();
    const columns = page.getByRole('menu', { name: 'Table columns' });
    for (const name of ['Last login', 'Account created']) {
      const field = columns.getByRole('menuitemcheckbox', { name, exact: true });
      await expect(field).toHaveAttribute('aria-checked', 'false');
      await field.click();
    }
    await page.keyboard.press('Escape');
    if (width === 390) await table.getByRole('button', { name: /Show details/ }).click();
    const scope = width === 390 ? table.locator('.data-table-expanded') : table.locator('tbody');
    await expect(scope.locator('time')).toHaveAttribute('datetime', '2026-08-15T13:00:00.000Z');
    await expect(scope.locator('time')).toHaveAttribute('title', /2026/);
    await expect(scope.getByText('Not recorded', { exact: true })).toBeVisible();

    await toolbar.getByRole('button', { name: 'Export', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Export CSV' }).click();
    await expect.poll(() => exported).toEqual([{ role: 'user', format: 'csv', locale: 'en',
      columns: ['name', 'account_status', 'application_role', 'last_login_at', 'created_at'] }]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
