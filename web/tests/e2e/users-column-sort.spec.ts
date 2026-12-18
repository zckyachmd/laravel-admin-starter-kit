import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';
const account = { id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, is_disabled: false,
  platform_role: null, last_login_at: '2026-06-12T01:00:00Z', created_at: '2026-05-01T02:00:00Z' };

for (const width of [390, 1440]) {
  test('sortable directory headers keep filters, pagination and visible columns at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
      meta: { account_preferences: { locale: 'en', theme: 'light' } },
    } }));
    const requests: Array<URLSearchParams> = [];
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
      const query = new URL(route.request().url()).searchParams;
      requests.push(query);
      return route.fulfill({ json: {
        data: [account], meta: { current_page: Number(query.get('page') ?? '1'), last_page: 3, per_page: 25, total: 75,
          next_cursor: null, can_export: true, stats: { total: 75, active: 75, disabled: 0, requires_setup: 0 } },
      } });
    });
    await page.route(`**/api/v1/users/${fixtureId(42)}`, (route) => route.fulfill({ json: { data: account } }));
    let exportPayload: unknown;
    await page.route('**/api/v1/users/exports', (route) => {
      exportPayload = route.request().postDataJSON();
      return route.fulfill({ status: 202, json: { data: { id: 'fixture-export', status: 'queued' } } });
    });

    const choices = 'status,last_login_at,created_at';
    await page.goto(prefix + '/users?lang=en&view=page&page=3&q=Nara&role=user&columns=' + choices);
    const table = page.getByRole('table', { name: 'User Directory' });
    const status = table.getByRole('columnheader', { name: 'Status', exact: true });
    await expect(table.getByRole('columnheader', { name: 'Name', exact: true })).toHaveAttribute('aria-sort', 'ascending');
    await status.getByRole('button').press('Enter');
    await expect(status).toHaveAttribute('aria-sort', 'ascending');
    await expect(status.getByRole('button')).toBeFocused();
    await expect(table.locator('th[aria-sort]')).toHaveCount(1);
    await expect(page).toHaveURL((url) => !url.searchParams.has('page') && url.searchParams.get('sort') === 'status_asc'
      && url.searchParams.get('q') === 'Nara' && url.searchParams.get('role') === 'user' && url.searchParams.get('columns') === choices);
    await expect.poll(() => requests.at(-1)?.get('sort')).toBe('status_asc');
    expect(requests.at(-1)?.get('page')).toBe('1');
    expect(requests.at(-1)?.has('columns')).toBe(false);

    await status.getByRole('button').click();
    await expect(status).toHaveAttribute('aria-sort', 'descending');
    let selectedSort = 'status_desc';
    if (width === 1440) {
      const login = table.getByRole('columnheader', { name: 'Last login', exact: true });
      const created = table.getByRole('columnheader', { name: 'Account created', exact: true });
      await login.getByRole('button').click();
      await expect(login).toHaveAttribute('aria-sort', 'descending');
      const viewport = page.locator('.users-page-rows');
      const createdButton = created.getByRole('button');
      await createdButton.scrollIntoViewIfNeeded();
      const horizontal = await viewport.evaluate((element) => element.scrollLeft);
      await createdButton.press('Enter');
      await expect(created).toHaveAttribute('aria-sort', 'descending');
      await expect(createdButton).toBeFocused();
      await expect.poll(() => viewport.evaluate((element) => element.scrollLeft)).toBe(horizontal);
      await expect(table.locator('th[aria-sort]')).toHaveCount(1);
      selectedSort = 'created_at_desc';
    } else {
      await expect(table.getByRole('columnheader', { name: 'Last login', exact: true })).toHaveCount(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

    await page.screenshot({ path: info.outputPath('directory-sort.png'), animations: 'disabled' });
    await page.goBack();
    await expect(page).not.toHaveURL((url) => url.searchParams.get('sort') === selectedSort);
    await page.goForward();
    await expect(page).toHaveURL((url) => url.searchParams.get('sort') === selectedSort);
    await expect(table.locator('th[aria-sort]')).toHaveCount(1);

    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Export CSV' }).click();
    await expect.poll(() => exportPayload).toMatchObject({ q: 'Nara', role: 'user', sort: selectedSort,
      columns: ['name', 'account_status', 'last_login_at', 'created_at'] });
    const action = page.getByRole('button', { name: 'Actions for Nara Lestari' });
    await action.scrollIntoViewIfNeeded();
    await action.focus();
    await page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
    await action.press('Enter');
    await page.getByRole('menuitem', { name: 'View details' }).click();
    const drawer = page.getByRole('dialog', { name: 'User details' });
    await drawer.getByRole('button', { name: 'Close user details' }).click();
    await expect(page).toHaveURL((url) => url.pathname === prefix + '/users'
      && url.searchParams.get('sort') === selectedSort && url.searchParams.get('columns') === choices);
  });
}
