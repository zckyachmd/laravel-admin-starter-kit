import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

test('export menu queues both formats with the current filters and blocks duplicate activation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
    data: [{ id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, is_disabled: false }],
    meta: { current_page: 1, last_page: 1, total: 2, per_page: 25, can_export: true,
      stats: { total: 2, active: 2, disabled: 0 }, teams: [{ id: fixtureId(3), name: 'Operations' }] },
  } }));
  await page.route('**/api/v1/auth/csrf', (route) => route.fulfill({
    status: 204, headers: { 'Set-Cookie': 'XSRF-TOKEN=test-csrf; Path=/; SameSite=Lax' },
  }));
  const requests: unknown[] = [];
  let allowResponse!: () => void;
  const gate = new Promise<void>((resolve) => { allowResponse = resolve; });
  await page.route('**/api/v1/users/exports', async (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().headers()['x-expected-account']).toBe(fixtureId(200));
    expect(route.request().headers()['x-xsrf-token']).toBe('test-csrf');
    requests.push(route.request().postDataJSON());
    await gate;
    await route.fulfill({ status: 202, json: { data: { id: 'export-' + requests.length, status: 'queued' } } });
  });
  await page.goto(`/users?lang=en&team_id=${fixtureId(3)}&sort=name_desc`);
  const trigger = page.getByRole('button', { name: 'Export', exact: true });
  const menu = page.getByRole('menu', { name: 'Export' });
  await trigger.press('Enter');
  await expect(menu.getByText('2 matching accounts')).toBeVisible();
  const csv = menu.getByRole('menuitem', { name: 'Export CSV' });
  await expect(csv).toBeFocused();
  await csv.press('Enter');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-busy', 'true');
  await trigger.press('ArrowDown');
  await expect(menu).toBeHidden();
  await expect.poll(() => requests.length).toBe(1);
  allowResponse();
  await expect(trigger).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByText('Export queued', { exact: true })).toBeVisible();
  await trigger.click();
  await menu.getByRole('menuitem', { name: 'Export XLSX' }).click();
  await expect(trigger).toHaveAttribute('aria-busy', 'false');
  expect(requests).toEqual([
    { team_id: fixtureId(3), sort: 'name_desc', format: 'csv', locale: 'en', columns: ['name', 'account_status', 'application_role'] },
    { team_id: fixtureId(3), sort: 'name_desc', format: 'xlsx', locale: 'en', columns: ['name', 'account_status', 'application_role'] },
  ]);
});
